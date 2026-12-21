import asyncio
import logging
import time
from collections import defaultdict
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Set

from fastapi import WebSocket
from pymongo import ASCENDING

from app.database import get_db
from app.models.documents import BALLS_COLLECTION
from app.services.stats_service import serialize_ball
from app.utils.redis_client import redis_manager

logger = logging.getLogger(__name__)

CLIENT_QUEUE_MAXSIZE = 256
CLIENT_SEND_TIMEOUT_SECONDS = 5.0


@dataclass(eq=False)
class ClientConnection:
    websocket: WebSocket
    match_id: str
    buffering: bool = True
    buffer: List[Dict[str, Any]] = field(default_factory=list)
    last_sent_seq: int = 0
    send_lock: asyncio.Lock = field(default_factory=asyncio.Lock)
    queue: asyncio.Queue = field(
        default_factory=lambda: asyncio.Queue(maxsize=CLIENT_QUEUE_MAXSIZE)
    )
    writer_task: Optional[asyncio.Task] = None
    closed: bool = False


class WebSocketManager:
    """
    Production-hardened WebSocket room manager supporting:
    - Non-blocking O(N) fan-out via bounded per-client asyncio.Queue
    - Slow-client isolation & eviction (QueueFull or send timeout)
    - Race-free missed-ball replay: subscribe+buffer -> DB high-water -> replay -> drain -> live
    - Duplicate seq suppression
    - Distributed Redis Pub/Sub fan-out across multiple FastAPI instances (G1)
    """

    def __init__(self) -> None:
        self._rooms: Dict[str, Set[ClientConnection]] = defaultdict(set)

    @property
    def total_connections(self) -> int:
        return sum(len(conns) for conns in self._rooms.values())

    def match_connection_count(self, match_id: str) -> int:
        return len(self._rooms.get(match_id, set()))

    async def _writer_loop(self, conn: ClientConnection) -> None:
        try:
            while not conn.closed:
                event = await conn.queue.get()
                if event is None:
                    break
                if event.get("type") == "ball":
                    seq = int(event.get("seq", 0))
                    if seq <= conn.last_sent_seq:
                        continue
                    await asyncio.wait_for(
                        conn.websocket.send_json(event),
                        timeout=CLIENT_SEND_TIMEOUT_SECONDS,
                    )
                    conn.last_sent_seq = seq
                else:
                    await asyncio.wait_for(
                        conn.websocket.send_json(event),
                        timeout=CLIENT_SEND_TIMEOUT_SECONDS,
                    )
        except asyncio.CancelledError:
            raise
        except Exception:
            self.disconnect(conn)

    async def connect_and_replay(
        self, websocket: WebSocket, match_id: str, since: int = 0
    ) -> ClientConnection:
        await websocket.accept()
        conn = ClientConnection(
            websocket=websocket,
            match_id=match_id,
            buffering=True,
            last_sent_seq=max(0, since),
        )
        # Step 1: Subscribe to live events BEFORE reading DB so no event is missed in the gap
        self._rooms[match_id].add(conn)

        try:
            db = get_db()
            # Step 2: Read persisted DB high-water seq
            latest = await db[BALLS_COLLECTION].find_one(
                {"match_id": match_id},
                sort=[("seq", -1)],
                projection={"seq": 1},
            )
            high_water = int(latest["seq"]) if latest else 0

            # Step 3: Replay all missing database balls in ascending seq order
            if high_water > since:
                cursor = db[BALLS_COLLECTION].find(
                    {
                        "match_id": match_id,
                        "seq": {"$gt": since, "$lte": high_water},
                    }
                ).sort("seq", ASCENDING)
                missed_balls = await cursor.to_list(length=5000)
                for ball_doc in missed_balls:
                    event = serialize_ball(ball_doc)
                    event["replayed"] = True
                    seq = int(event["seq"])
                    if seq > conn.last_sent_seq:
                        await asyncio.wait_for(
                            conn.websocket.send_json(event),
                            timeout=CLIENT_SEND_TIMEOUT_SECONDS,
                        )
                        conn.last_sent_seq = seq

            # Step 4: Drain buffered live events in ascending sequence (deduping by seq)
            async with conn.send_lock:
                buffered = conn.buffer
                conn.buffer = []
                ball_events = sorted(
                    [e for e in buffered if e.get("type") == "ball"],
                    key=lambda x: int(x.get("seq", 0)),
                )
                other_events = [e for e in buffered if e.get("type") != "ball"]
                for evt in ball_events:
                    seq = int(evt.get("seq", 0))
                    if seq > conn.last_sent_seq:
                        await asyncio.wait_for(
                            conn.websocket.send_json(evt),
                            timeout=CLIENT_SEND_TIMEOUT_SECONDS,
                        )
                        conn.last_sent_seq = seq
                for evt in other_events:
                    await asyncio.wait_for(
                        conn.websocket.send_json(evt),
                        timeout=CLIENT_SEND_TIMEOUT_SECONDS,
                    )
                # Step 5: Start dedicated non-blocking writer task & switch to live mode
                conn.buffering = False
                conn.writer_task = asyncio.create_task(self._writer_loop(conn))
        except Exception as exc:
            logger.debug("Client disconnected during replay: %s", exc)
            self.disconnect(conn)
            raise

        return conn

    def disconnect(self, conn: ClientConnection) -> None:
        if conn.closed:
            return
        conn.closed = True
        room = self._rooms.get(conn.match_id)
        if room and conn in room:
            room.discard(conn)
            if not room:
                self._rooms.pop(conn.match_id, None)
        if conn.writer_task is not None and not conn.writer_task.done():
            conn.writer_task.cancel()

    async def enqueue_for_client(self, conn: ClientConnection, event: Dict[str, Any]) -> None:
        if conn.closed:
            return
        if conn.buffering:
            if len(conn.buffer) < CLIENT_QUEUE_MAXSIZE:
                conn.buffer.append(event)
            else:
                logger.warning("Evicting slow buffering client in room %s", conn.match_id)
                self.disconnect(conn)
            return
        try:
            conn.queue.put_nowait(event)
        except asyncio.QueueFull:
            logger.warning("Evicting slow client (queue full) in room %s", conn.match_id)
            self.disconnect(conn)

    async def broadcast_local(self, match_id: str, event: Dict[str, Any]) -> None:
        room = list(self._rooms.get(match_id, set()))
        if not room:
            return
        for conn in room:
            await self.enqueue_for_client(conn, event)

    async def publish_event(self, match_id: str, event: Dict[str, Any]) -> None:
        """
        Publish event to Redis Pub/Sub so all FastAPI instances broadcast it to their
        connected clients. Stamps serverTsMs on live ball events if not already present.
        """
        if event.get("type") == "ball" and "serverTsMs" not in event:
            event["serverTsMs"] = int(time.time() * 1000)
        published = await redis_manager.publish_match_event(match_id, event)
        if not published:
            await self.broadcast_local(match_id, event)


ws_manager = WebSocketManager()

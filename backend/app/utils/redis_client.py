import asyncio
import json
import logging
import time
import uuid
from collections import defaultdict, deque
from typing import Any, Awaitable, Callable, Deque, Dict, Optional

import redis.asyncio as aioredis

from app.config import get_settings

logger = logging.getLogger(__name__)


class RedisManager:
    """
    Async Redis wrapper providing:
    - Distributed Pub/Sub for multi-instance WebSocket fan-out (G1)
    - Distributed sliding/fixed-window rate limiting (chat & login)
    - Distributed simulator leader election lock
    - Graceful local in-memory fallback if Redis is unavailable
    """

    def __init__(self) -> None:
        self.client: Optional[aioredis.Redis] = None
        self.connected: bool = False
        self.instance_id: str = f"inst-{uuid.uuid4().hex[:10]}"
        self._local_rate_windows: Dict[str, Deque[float]] = defaultdict(deque)
        self._pubsub_task: Optional[asyncio.Task] = None
        self._pubsub: Optional[aioredis.client.PubSub] = None

    async def connect(self, url: Optional[str] = None) -> None:
        settings = get_settings()
        redis_url = url or settings.REDIS_URL
        try:
            self.client = aioredis.from_url(
                redis_url,
                encoding="utf-8",
                decode_responses=True,
                socket_connect_timeout=2,
                socket_timeout=2,
            )
            await self.client.ping()
            self.connected = True
            logger.info("Connected to Redis (%s) as %s", redis_url, self.instance_id)
        except Exception as exc:
            self.connected = False
            self.client = None
            logger.warning("Redis unavailable (%s); falling back to local mode.", exc)

    async def close(self) -> None:
        if self._pubsub_task is not None:
            self._pubsub_task.cancel()
            try:
                await self._pubsub_task
            except asyncio.CancelledError:
                pass
            self._pubsub_task = None
        if self._pubsub is not None:
            try:
                await self._pubsub.aclose()
            except Exception:
                pass
            self._pubsub = None
        if self.client is not None:
            try:
                await self.client.aclose()
            except Exception:
                pass
            self.client = None
        self.connected = False

    async def ping(self) -> bool:
        if self.client is None:
            return False
        try:
            res = await self.client.ping()
            self.connected = bool(res)
            return self.connected
        except Exception:
            self.connected = False
            return False

    _SLIDING_WINDOW_LUA = """
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window_start = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local member = ARGV[4]
local ttl = tonumber(ARGV[5])

redis.call('ZREMRANGEBYSCORE', key, 0, window_start)
local count = redis.call('ZCARD', key)
if count >= limit then
    return 0
end
redis.call('ZADD', key, now, member)
redis.call('EXPIRE', key, ttl)
return 1
"""

    async def check_rate_limit(self, key: str, limit: int, window_seconds: int) -> bool:
        """
        Returns True if request is allowed, False if rate limit exceeded.
        Uses an atomic Redis Lua sliding-window script when available, otherwise in-memory deque.
        """
        now = time.time()
        window_start = now - window_seconds

        if self.client is not None and self.connected:
            try:
                member = f"{now}:{uuid.uuid4().hex[:8]}"
                allowed = await self.client.eval(
                    self._SLIDING_WINDOW_LUA,
                    1,
                    key,
                    str(now),
                    str(window_start),
                    str(limit),
                    member,
                    str(window_seconds + 2),
                )
                return bool(int(allowed) == 1)
            except Exception as exc:
                logger.warning("Redis rate-limit fallback: %s", exc)

        # In-memory fallback
        q = self._local_rate_windows[key]
        while q and q[0] <= window_start:
            q.popleft()
        if len(q) >= limit:
            return False
        q.append(now)
        return True

    async def clear_rate_limit(self, key: str) -> None:
        self._local_rate_windows.pop(key, None)
        if self.client is not None and self.connected:
            try:
                await self.client.delete(key)
            except Exception:
                pass

    async def acquire_leader_lock(self, lock_key: str, ttl_seconds: int = 8) -> bool:
        """
        Distributed simulator leader lock.
        If this instance already holds the lock, renew TTL and return True.
        If no one holds the lock, claim it atomically and return True.
        """
        if self.client is None or not self.connected:
            return True
        try:
            acquired = await self.client.set(
                lock_key, self.instance_id, nx=True, ex=ttl_seconds
            )
            if acquired:
                return True
            holder = await self.client.get(lock_key)
            if holder == self.instance_id:
                await self.client.expire(lock_key, ttl_seconds)
                return True
            return False
        except Exception as exc:
            logger.warning("Leader lock error (%s); assuming local leader.", exc)
            return True

    async def release_leader_lock(self, lock_key: str) -> None:
        if self.client is None or not self.connected:
            return
        try:
            holder = await self.client.get(lock_key)
            if holder == self.instance_id:
                await self.client.delete(lock_key)
        except Exception:
            pass

    async def publish_match_event(self, match_id: str, event: Dict[str, Any]) -> bool:
        if self.client is None or not self.connected:
            return False
        try:
            envelope = {
                "origin": self.instance_id,
                "match_id": match_id,
                "event": event,
            }
            await self.client.publish(f"krikbuzz:match:{match_id}", json.dumps(envelope))
            return True
        except Exception as exc:
            logger.warning("Redis publish failed: %s", exc)
            return False

    async def start_subscriber(
        self, on_message: Callable[[str, Dict[str, Any]], Awaitable[None]]
    ) -> None:
        if self.client is None or not self.connected:
            return
        if self._pubsub_task is not None and not self._pubsub_task.done():
            return

        # Use a dedicated Redis connection for Pub/Sub without short socket_timeout
        settings = get_settings()
        sub_client = aioredis.from_url(
            settings.REDIS_URL,
            encoding="utf-8",
            decode_responses=True,
        )
        self._pubsub = sub_client.pubsub()
        await self._pubsub.psubscribe("krikbuzz:match:*")

        async def _reader() -> None:
            assert self._pubsub is not None
            try:
                async for msg in self._pubsub.listen():
                    if msg.get("type") != "pmessage":
                        continue
                    raw_data = msg.get("data")
                    if not isinstance(raw_data, str):
                        continue
                    try:
                        envelope = json.loads(raw_data)
                        match_id = envelope.get("match_id")
                        event = envelope.get("event")
                        if match_id and isinstance(event, dict):
                            await on_message(match_id, event)
                    except Exception as exc:
                        logger.warning("Pub/Sub message parse error: %s", exc)
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                logger.warning("Redis Pub/Sub reader stopped: %s", exc)
            finally:
                try:
                    await sub_client.aclose()
                except Exception:
                    pass

        self._pubsub_task = asyncio.create_task(_reader())


redis_manager = RedisManager()

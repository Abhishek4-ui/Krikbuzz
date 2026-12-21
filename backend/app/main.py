import asyncio
import logging
from contextlib import asynccontextmanager
from typing import Dict

from fastapi import FastAPI, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware

from app.config import get_settings
from app.database import mongo_manager
from app.routers import admin, ask, auth, chat, leaderboard, matches, predictions
from app.services.seed_service import seed_database
from app.services.stats_service import warm_match_cache
from app.simulator.engine import commentary_worker, simulator_runner
from app.utils.redis_client import redis_manager
from app.websocket.manager import ws_manager

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    await mongo_manager.connect()
    await seed_database()
    await warm_match_cache("demo")
    await redis_manager.connect()
    await redis_manager.start_subscriber(ws_manager.broadcast_local)
    commentary_worker.start()
    simulator_runner.start()
    yield
    # Shutdown
    await simulator_runner.stop()
    await commentary_worker.stop()
    await redis_manager.close()
    await mongo_manager.close()


settings = get_settings()

app = FastAPI(
    title="Krikbuzz Live — AI-Powered Real-Time Cricket Match Centre",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(GZipMiddleware, minimum_size=512)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register REST routers
app.include_router(auth.router)
app.include_router(matches.router)
app.include_router(predictions.router)
app.include_router(leaderboard.router)
app.include_router(chat.router)
app.include_router(ask.router)
app.include_router(admin.router)


@app.get("/", tags=["Health"])
async def root() -> Dict[str, str]:
    return {"service": "krikbuzz-live-backend", "status": "ok"}


@app.get("/api/health", tags=["Health"])
async def health() -> Dict[str, str]:
    return {"status": "ok"}


@app.websocket("/ws")
async def websocket_endpoint(
    websocket: WebSocket,
    matchId: str = Query(default="demo"),
    since: int = Query(default=0, ge=0),
) -> None:
    try:
        conn = await ws_manager.connect_and_replay(websocket, match_id=matchId, since=since)
    except Exception:
        return

    async def _heartbeat() -> None:
        while not conn.closed:
            await asyncio.sleep(25)
            try:
                await ws_manager.enqueue_for_client(conn, {"type": "ping"})
            except Exception:
                break

    hb_task = asyncio.create_task(_heartbeat())
    try:
        while not conn.closed:
            data = await websocket.receive_json()
            if isinstance(data, dict) and data.get("type") == "ping":
                await ws_manager.enqueue_for_client(conn, {"type": "pong"})
    except WebSocketDisconnect:
        pass
    except Exception:
        pass
    finally:
        hb_task.cancel()
        ws_manager.disconnect(conn)

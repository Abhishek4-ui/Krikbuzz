from typing import Any, Dict
from fastapi import APIRouter, Depends

from app.ai.gemini_service import ai_service
from app.database import get_db, mongo_manager
from app.dependencies import require_admin
from app.models.documents import (
    BALLS_COLLECTION,
    CHAT_MESSAGES_COLLECTION,
    INNINGS_SUMMARIES_COLLECTION,
    MATCHES_COLLECTION,
    PREDICTIONS_COLLECTION,
    USERS_COLLECTION,
)
from app.simulator.engine import simulator_runner
from app.utils.redis_client import redis_manager
from app.websocket.manager import ws_manager

router = APIRouter(prefix="/api/admin", tags=["Admin"])


@router.get("/stats")
async def admin_stats(_admin: dict = Depends(require_admin)) -> Dict[str, Any]:
    db = get_db()
    total_users = await db[USERS_COLLECTION].count_documents({})
    active_matches = await db[MATCHES_COLLECTION].count_documents({"status": "live"})
    total_balls = await db[BALLS_COLLECTION].count_documents({})
    total_predictions = await db[PREDICTIONS_COLLECTION].count_documents({})
    approved_chat = await db[CHAT_MESSAGES_COLLECTION].count_documents({"moderation_status": "approved"})
    rejected_chat = await db[CHAT_MESSAGES_COLLECTION].count_documents({"moderation_status": "rejected"})
    total_summaries = await db[INNINGS_SUMMARIES_COLLECTION].count_documents({})

    mongo_ok = await mongo_manager.ping()
    redis_ok = await redis_manager.ping()

    demo_match = await db[MATCHES_COLLECTION].find_one({"_id": "demo"})

    return {
        "total_users": total_users,
        "active_matches": active_matches,
        "total_deliveries": total_balls,
        "connected_ws_clients": ws_manager.total_connections,
        "total_predictions": total_predictions,
        "approved_chat_messages": approved_chat,
        "rejected_chat_messages": rejected_chat,
        "innings_summaries_count": total_summaries,
        "ai_status": ai_service.status,
        "redis_status": "connected" if redis_ok else "fallback (disconnected)",
        "database_status": "connected" if mongo_ok else "disconnected",
        "database_transactions": mongo_manager.supports_transactions,
        "backend_health": "ok",
        "instance_id": redis_manager.instance_id,
        "simulator": {
            "running": simulator_runner.running,
            "is_leader": simulator_runner.is_leader,
            "deliveries_generated_this_instance": simulator_runner.deliveries_generated,
            "demo_sequence": demo_match.get("current_sequence", 0) if demo_match else 0,
            "demo_cycle": demo_match.get("current_cycle", 1) if demo_match else 1,
            "demo_innings": demo_match.get("current_innings", 1) if demo_match else 1,
        },
    }

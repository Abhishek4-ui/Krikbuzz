from typing import Any, Dict
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pymongo import DESCENDING

from app.ai.gemini_service import ai_service
from app.database import get_db
from app.dependencies import get_current_user
from app.models.documents import (
    CHAT_MESSAGES_COLLECTION,
    MATCHES_COLLECTION,
    build_chat_message_doc,
)
from app.schemas.match import ChatCreateRequest
from app.utils.redis_client import redis_manager
from app.utils.security import sanitize_text
from app.websocket.manager import ws_manager

router = APIRouter(prefix="/api/matches", tags=["Fan Chat"])


def serialize_chat(doc: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": doc["_id"],
        "match_id": doc["match_id"],
        "user_id": doc["user_id"],
        "user_name": doc.get("user_name", "Fan"),
        "text": doc["text"],
        "moderation_status": doc["moderation_status"],
        "created_at": doc["created_at"].isoformat() if doc.get("created_at") else None,
    }


@router.get("/{match_id}/chat")
async def get_chat_history(
    match_id: str,
    limit: int = Query(default=50, ge=1, le=200),
) -> Dict[str, Any]:
    db = get_db()
    exists = await db[MATCHES_COLLECTION].find_one({"_id": match_id}, projection={"_id": 1})
    if exists is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Match not found")

    docs = await db[CHAT_MESSAGES_COLLECTION].find(
        {"match_id": match_id, "moderation_status": "approved"}
    ).sort("created_at", DESCENDING).limit(limit).to_list(length=limit)
    docs.reverse()
    return {"messages": [serialize_chat(d) for d in docs]}


@router.post("/{match_id}/chat", status_code=status.HTTP_201_CREATED)
async def post_chat_message(
    match_id: str,
    payload: ChatCreateRequest,
    current_user: dict = Depends(get_current_user),
) -> Dict[str, Any]:
    db = get_db()
    exists = await db[MATCHES_COLLECTION].find_one({"_id": match_id}, projection={"_id": 1})
    if exists is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Match not found")

    # Distributed rate limit: max 5 messages per 10 seconds per fan -> HTTP 429
    rate_key = f"rl:chat:{match_id}:{current_user['_id']}"
    allowed_rate = await redis_manager.check_rate_limit(rate_key, limit=5, window_seconds=10)
    if not allowed_rate:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Rate limit exceeded: maximum 5 messages per 10 seconds.",
        )

    clean_text = sanitize_text(payload.text)
    if not clean_text or len(clean_text) > 300:
        raise HTTPException(
            status_code=422,
            detail="Message must be between 1 and 300 characters.",
        )

    # AI + local moderation -> abusive messages return HTTP 422 and are NEVER broadcast
    is_allowed, reason = await ai_service.moderate_chat_message(clean_text)
    if not is_allowed:
        rejected_doc = build_chat_message_doc(
            match_id=match_id,
            user_id=current_user["_id"],
            user_name=current_user["name"],
            text=clean_text,
            moderation_status="rejected",
            moderation_reason=reason,
        )
        await db[CHAT_MESSAGES_COLLECTION].insert_one(rejected_doc)
        raise HTTPException(
            status_code=422,
            detail=reason or "Message blocked by moderation.",
        )

    # Persist approved message BEFORE broadcasting
    msg_doc = build_chat_message_doc(
        match_id=match_id,
        user_id=current_user["_id"],
        user_name=current_user["name"],
        text=clean_text,
        moderation_status="approved",
    )
    await db[CHAT_MESSAGES_COLLECTION].insert_one(msg_doc)
    serialized = serialize_chat(msg_doc)

    await ws_manager.publish_event(
        match_id,
        {
            "type": "chat",
            "matchId": match_id,
            "message": serialized,
        },
    )

    return {"message": serialized}

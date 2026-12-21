from typing import Dict
from fastapi import APIRouter, HTTPException, status

from app.ai.gemini_service import ai_service
from app.schemas.match import AskMatchRequest
from app.services.stats_service import build_match_snapshot

router = APIRouter(prefix="/api/matches", tags=["Ask the Match AI"])


@router.post("/{match_id}/ask")
async def ask_the_match(match_id: str, payload: AskMatchRequest) -> Dict[str, str]:
    snapshot = await build_match_snapshot(match_id)
    if snapshot is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Match not found")

    answer = await ai_service.ask_the_match(payload.question, snapshot)
    return {"answer": answer}

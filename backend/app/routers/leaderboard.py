from typing import Any, Dict, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.database import get_db
from app.dependencies import get_optional_user
from app.models.documents import MATCHES_COLLECTION
from app.services.prediction_service import get_leaderboard

router = APIRouter(prefix="/api/matches", tags=["Leaderboard"])


@router.get("/{match_id}/leaderboard")
async def match_leaderboard(
    match_id: str,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    current_user: Optional[dict] = Depends(get_optional_user),
) -> Dict[str, Any]:
    db = get_db()
    exists = await db[MATCHES_COLLECTION].find_one({"_id": match_id}, projection={"_id": 1})
    if exists is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Match not found")

    user_id = current_user["_id"] if current_user else None
    return await get_leaderboard(
        match_id=match_id,
        current_user_id=user_id,
        page=page,
        page_size=page_size,
    )

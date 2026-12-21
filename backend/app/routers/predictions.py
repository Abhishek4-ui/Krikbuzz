from typing import Any, Dict
from fastapi import APIRouter, Depends, status

from app.dependencies import get_current_user
from app.schemas.match import PredictionCreateRequest
from app.services.prediction_service import create_prediction, get_user_predictions

router = APIRouter(prefix="/api/matches", tags=["Predictions"])


@router.post("/{match_id}/predictions", status_code=status.HTTP_201_CREATED)
async def submit_prediction(
    match_id: str,
    payload: PredictionCreateRequest,
    current_user: dict = Depends(get_current_user),
) -> Dict[str, Any]:
    prediction = await create_prediction(
        user=current_user,
        match_id=match_id,
        innings=payload.innings,
        over=payload.over,
        bucket=payload.bucket,
    )
    return {"prediction": prediction}


@router.get("/{match_id}/predictions/me")
async def my_predictions(
    match_id: str,
    current_user: dict = Depends(get_current_user),
) -> Dict[str, Any]:
    return await get_user_predictions(match_id=match_id, user_id=current_user["_id"])

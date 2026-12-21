from typing import Any, Dict, List
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pymongo import ASCENDING

from app.database import get_db
from app.dependencies import require_admin
from app.models.documents import BALLS_COLLECTION, MATCHES_COLLECTION
from app.services.stats_service import build_match_snapshot, serialize_ball
from app.simulator.engine import simulate_one_delivery

router = APIRouter(prefix="/api/matches", tags=["Matches"])


@router.get("")
async def list_matches() -> List[Dict[str, Any]]:
    db = get_db()
    docs = await db[MATCHES_COLLECTION].find({}).to_list(length=50)
    results = []
    for doc in docs:
        snap = await build_match_snapshot(doc["_id"])
        if snap is not None:
            results.append(snap)
    return results


@router.get("/{match_id}")
async def get_match(match_id: str) -> Dict[str, Any]:
    snap = await build_match_snapshot(match_id)
    if snap is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Match not found")
    return snap


@router.get("/{match_id}/balls")
async def get_match_balls(
    match_id: str,
    since: int = Query(default=0, ge=0, description="Return all deliveries with seq > since"),
) -> Dict[str, Any]:
    db = get_db()
    match_doc = await db[MATCHES_COLLECTION].find_one({"_id": match_id}, projection={"_id": 1})
    if match_doc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Match not found")

    cursor = db[BALLS_COLLECTION].find(
        {"match_id": match_id, "seq": {"$gt": since}}
    ).sort("seq", ASCENDING)
    docs = await cursor.to_list(length=5000)
    return {"balls": [serialize_ball(b) for b in docs]}


@router.post("/{match_id}/simulate")
async def simulate_delivery(
    match_id: str,
    _admin: dict = Depends(require_admin),
) -> Dict[str, Any]:
    db = get_db()
    match_doc = await db[MATCHES_COLLECTION].find_one({"_id": match_id}, projection={"_id": 1})
    if match_doc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Match not found")

    ball_event = await simulate_one_delivery(match_id, schedule_background_tasks=True)
    return {"status": "simulated", "ball": ball_event}

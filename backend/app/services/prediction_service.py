from typing import Any, Dict, List, Optional
from pymongo import DESCENDING
from pymongo.asynchronous.client_session import AsyncClientSession
from pymongo.errors import DuplicateKeyError
from fastapi import HTTPException, status

from app.database import get_db, mongo_manager
from app.utils.locks import get_match_lock
from app.models.documents import (
    BALLS_COLLECTION,
    INNINGS_COLLECTION,
    MATCHES_COLLECTION,
    PREDICTIONS_COLLECTION,
    build_prediction_doc,
    utcnow,
)

BUCKET_ORDER = ["0-5", "6-10", "11+"]


def runs_to_bucket(runs: int) -> str:
    if runs <= 5:
        return "0-5"
    if runs <= 10:
        return "6-10"
    return "11+"


def calculate_prediction_points(predicted_bucket: str, actual_bucket: str) -> int:
    if predicted_bucket == actual_bucket:
        return 10
    p_idx = BUCKET_ORDER.index(predicted_bucket)
    a_idx = BUCKET_ORDER.index(actual_bucket)
    if abs(p_idx - a_idx) == 1:
        return 3
    return 0


def serialize_prediction(doc: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": doc["_id"],
        "user_id": doc["user_id"],
        "user_name": doc.get("user_name", "Fan"),
        "match_id": doc["match_id"],
        "innings": doc["innings"],
        "over": doc["over"],
        "bucket": doc["bucket"],
        "actual_runs": doc.get("actual_runs"),
        "actual_bucket": doc.get("actual_bucket"),
        "points": doc.get("points", 0),
        "status": doc["status"],
        "created_at": doc["created_at"].isoformat() if doc.get("created_at") else None,
    }


async def create_prediction(
    user: Dict[str, Any],
    match_id: str,
    innings: int,
    over: int,
    bucket: str,
) -> Dict[str, Any]:
    db = get_db()
    match_doc = await db[MATCHES_COLLECTION].find_one({"_id": match_id})
    if match_doc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Match not found")

    max_overs = match_doc.get("max_overs", 20)
    if over < 1 or over > max_overs:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Over must be between 1 and {max_overs}",
        )

    # Check if innings already completed or older than current innings
    if innings < match_doc.get("current_innings", 1):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Predictions are locked for completed innings",
        )

    inn_doc = await db[INNINGS_COLLECTION].find_one(
        {"match_id": match_id, "innings_number": innings}
    )
    if inn_doc is not None and inn_doc.get("status") != "in_progress":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Predictions are locked because this innings has ended",
        )

    async with get_match_lock(match_id):
        # Lock check: if ANY delivery (including wide or no-ball) has occurred in this (match_id, innings, over), lock!
        first_ball = await db[BALLS_COLLECTION].find_one(
            {"match_id": match_id, "innings": innings, "over": over}
        )
        if first_ball is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Predictions for innings {innings}, over {over} are already locked.",
            )

        # Also lock if legal_balls already passed this over
        inn_doc = await db[INNINGS_COLLECTION].find_one(
            {"match_id": match_id, "innings_number": innings}
        )
        if inn_doc is not None and (inn_doc.get("legal_balls", 0) // 6) + 1 > over:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Over {over} has already been completed.",
            )

        pred_doc = build_prediction_doc(
            user_id=user["_id"],
            user_name=user["name"],
            match_id=match_id,
            innings=innings,
            over=over,
            bucket=bucket,
        )
        try:
            await db[PREDICTIONS_COLLECTION].insert_one(pred_doc)
        except DuplicateKeyError:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="You have already submitted a prediction for this over.",
            )

    return serialize_prediction(pred_doc)


async def lock_over_predictions(
    match_id: str,
    innings: int,
    over: int,
    session: Optional[AsyncClientSession] = None,
) -> int:
    """Lock all open predictions as soon as the first delivery of an over is bowled."""
    db = get_db()
    res = await db[PREDICTIONS_COLLECTION].update_many(
        {
            "match_id": match_id,
            "innings": innings,
            "over": over,
            "status": "open",
        },
        {"$set": {"status": "locked", "updated_at": utcnow()}},
        session=session,
    )
    return int(res.modified_count)


async def settle_over_predictions(
    match_id: str,
    innings: int,
    over: int,
    session: Optional[AsyncClientSession] = None,
) -> int:
    """
    Idempotently settle all open/locked predictions for a completed over.
    Includes extras in total over runs. Never awards points twice.
    """
    db = get_db()

    async def _settle(sess: Optional[AsyncClientSession]) -> int:
        over_balls = await db[BALLS_COLLECTION].find(
            {"match_id": match_id, "innings": innings, "over": over},
            session=sess,
        ).to_list(length=50)
        actual_runs = sum(int(b["total_runs"]) for b in over_balls)
        actual_bucket = runs_to_bucket(actual_runs)

        pending = await db[PREDICTIONS_COLLECTION].find(
            {
                "match_id": match_id,
                "innings": innings,
                "over": over,
                "status": {"$in": ["open", "locked"]},
            },
            session=sess,
        ).to_list(length=10000)

        settled_count = 0
        now = utcnow()
        for pred in pending:
            pts = calculate_prediction_points(pred["bucket"], actual_bucket)
            # Conditional status guard ensures idempotency even under concurrency
            res = await db[PREDICTIONS_COLLECTION].update_one(
                {"_id": pred["_id"], "status": {"$in": ["open", "locked"]}},
                {
                    "$set": {
                        "actual_runs": actual_runs,
                        "actual_bucket": actual_bucket,
                        "points": pts,
                        "status": "scored",
                        "updated_at": now,
                    }
                },
                session=sess,
            )
            settled_count += int(res.modified_count)
        return settled_count

    if session is not None:
        return await _settle(session)
    return await mongo_manager.run_transaction(_settle)


async def cancel_incomplete_over_predictions(
    match_id: str,
    innings: int,
    over: int,
    session: Optional[AsyncClientSession] = None,
) -> int:
    """Cancel open/locked predictions for an over cut short by innings completion."""
    db = get_db()
    res = await db[PREDICTIONS_COLLECTION].update_many(
        {
            "match_id": match_id,
            "innings": innings,
            "over": {"$gte": over},
            "status": {"$in": ["open", "locked"]},
        },
        {"$set": {"status": "cancelled", "points": 0, "updated_at": utcnow()}},
        session=session,
    )
    return int(res.modified_count)


async def get_user_predictions(match_id: str, user_id: str, limit: int = 50) -> Dict[str, Any]:
    db = get_db()
    docs = await db[PREDICTIONS_COLLECTION].find(
        {"match_id": match_id, "user_id": user_id}
    ).sort("created_at", DESCENDING).limit(limit).to_list(length=limit)

    total_points = sum(int(d.get("points", 0)) for d in docs if d.get("status") == "scored")
    scored = [d for d in docs if d.get("status") == "scored"]
    correct = sum(1 for d in scored if d.get("points") == 10)
    accuracy = round((correct / len(scored)) * 100, 1) if scored else 0.0

    return {
        "predictions": [serialize_prediction(d) for d in docs],
        "total_points": total_points,
        "total_predictions": len(docs),
        "scored_predictions": len(scored),
        "correct_predictions": correct,
        "accuracy": accuracy,
    }


async def get_leaderboard(
    match_id: str,
    current_user_id: Optional[str] = None,
    page: int = 1,
    page_size: int = 50,
) -> Dict[str, Any]:
    db = get_db()
    pipeline = [
        {"$match": {"match_id": match_id, "status": {"$in": ["scored", "open", "locked"]}}},
        {
            "$group": {
                "_id": "$user_id",
                "user_name": {"$first": "$user_name"},
                "total_points": {
                    "$sum": {"$cond": [{"$eq": ["$status", "scored"]}, "$points", 0]}
                },
                "total_predictions": {"$sum": 1},
                "scored_predictions": {
                    "$sum": {"$cond": [{"$eq": ["$status", "scored"]}, 1, 0]}
                },
                "correct_predictions": {
                    "$sum": {"$cond": [{"$eq": ["$points", 10]}, 1, 0]}
                },
                "adjacent_predictions": {
                    "$sum": {"$cond": [{"$eq": ["$points", 3]}, 1, 0]}
                },
            }
        },
        {
            "$addFields": {
                "accuracy": {
                    "$cond": [
                        {"$gt": ["$scored_predictions", 0]},
                        {
                            "$round": [
                                {
                                    "$multiply": [
                                        {"$divide": ["$correct_predictions", "$scored_predictions"]},
                                        100,
                                    ]
                                },
                                1,
                            ]
                        },
                        0.0,
                    ]
                }
            }
        },
        {
            "$sort": {
                "total_points": -1,
                "correct_predictions": -1,
                "accuracy": -1,
                "user_name": 1,
            }
        },
    ]

    agg_cursor = await db[PREDICTIONS_COLLECTION].aggregate(pipeline)
    all_rows = await agg_cursor.to_list(length=5000)

    ranked = []
    current_user_rank = None
    for idx, row in enumerate(all_rows, start=1):
        entry = {
            "rank": idx,
            "user_id": row["_id"],
            "user_name": row.get("user_name") or "Fan",
            "total_points": int(row["total_points"]),
            "correct_predictions": int(row["correct_predictions"]),
            "adjacent_predictions": int(row["adjacent_predictions"]),
            "total_predictions": int(row["total_predictions"]),
            "scored_predictions": int(row["scored_predictions"]),
            "accuracy": float(row["accuracy"]),
        }
        ranked.append(entry)
        if current_user_id and row["_id"] == current_user_id:
            current_user_rank = entry

    start = max((page - 1) * page_size, 0)
    end = start + page_size

    return {
        "match_id": match_id,
        "entries": ranked[start:end],
        "leaderboard": ranked[start:end],
        "total": len(ranked),
        "page": page,
        "page_size": page_size,
        "current_user_rank": current_user_rank,
    }

"""MongoDB collection names and document factories for Krikbuzz Live."""

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
import uuid


USERS_COLLECTION = "users"
MATCHES_COLLECTION = "matches"
INNINGS_COLLECTION = "innings"
PLAYERS_COLLECTION = "players"
BALLS_COLLECTION = "balls"
PREDICTIONS_COLLECTION = "predictions"
CHAT_MESSAGES_COLLECTION = "chat_messages"
INNINGS_SUMMARIES_COLLECTION = "innings_summaries"


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def new_id() -> str:
    return uuid.uuid4().hex


def build_user_doc(name: str, email: str, password_hash: str, role: str = "fan") -> Dict[str, Any]:
    now = utcnow()
    return {
        "_id": new_id(),
        "name": name.strip(),
        "email": email.strip().lower(),
        "password_hash": password_hash,
        "role": role,
        "created_at": now,
        "updated_at": now,
    }


def build_match_doc(
    match_id: str,
    team_a: str,
    team_b: str,
    team_a_short: str,
    team_b_short: str,
    match_format: str = "T20",
    max_overs: int = 20,
    venue: str = "Krikbuzz National Stadium",
) -> Dict[str, Any]:
    now = utcnow()
    return {
        "_id": match_id,
        "team_a": team_a,
        "team_b": team_b,
        "team_a_short": team_a_short,
        "team_b_short": team_b_short,
        "format": match_format,
        "max_overs": max_overs,
        "venue": venue,
        "status": "live",
        "current_innings": 1,
        "current_sequence": 0,
        "current_cycle": 1,
        "target": None,
        "result_summary": None,
        "created_at": now,
        "updated_at": now,
    }


def build_innings_doc(
    match_id: str,
    innings_number: int,
    cycle: int,
    cycle_innings: int,
    batting_team: str,
    bowling_team: str,
    striker: str,
    non_striker: str,
    current_bowler: str,
    next_batter_index: int = 2,
    bowler_index: int = 0,
    target: Optional[int] = None,
) -> Dict[str, Any]:
    now = utcnow()
    return {
        "_id": f"{match_id}:inn:{innings_number}",
        "match_id": match_id,
        "innings_number": innings_number,
        "cycle": cycle,
        "cycle_innings": cycle_innings,  # 1 or 2 within the match cycle
        "batting_team": batting_team,
        "bowling_team": bowling_team,
        "total_runs": 0,
        "wickets": 0,
        "legal_balls": 0,
        "extras": {"wides": 0, "noballs": 0, "byes": 0, "legbyes": 0, "total": 0},
        "target": target,
        "striker": striker,
        "non_striker": non_striker,
        "current_bowler": current_bowler,
        "next_batter_index": next_batter_index,
        "bowler_index": bowler_index,
        "fall_of_wickets": [],
        "current_partnership": {"runs": 0, "balls": 0},
        "status": "in_progress",
        "created_at": now,
        "updated_at": now,
    }


def build_ball_doc(
    match_id: str,
    seq: int,
    innings: int,
    over: int,
    ball_number: int,
    batsman: str,
    non_striker: str,
    bowler: str,
    bat_runs: int,
    extras: int,
    extra_type: Optional[str],
    total_runs: int,
    is_legal: bool,
    is_wicket: bool,
    dismissal_type: Optional[str],
    score: int,
    wickets: int,
    overs: str,
    commentary: Optional[str] = None,
    commentary_source: str = "pending",
) -> Dict[str, Any]:
    return {
        "_id": f"{match_id}:seq:{seq}",
        "match_id": match_id,
        "seq": seq,
        "innings": innings,
        "over": over,
        "ball_number": ball_number,
        "batsman": batsman,
        "non_striker": non_striker,
        "bowler": bowler,
        "bat_runs": bat_runs,
        "extras": extras,
        "extra_type": extra_type,
        "total_runs": total_runs,
        "is_legal": is_legal,
        "is_wicket": is_wicket,
        "dismissal_type": dismissal_type,
        "score": score,
        "wickets": wickets,
        "overs": overs,
        "commentary": commentary,
        "commentary_source": commentary_source,
        "created_at": utcnow(),
    }


def build_prediction_doc(
    user_id: str,
    user_name: str,
    match_id: str,
    innings: int,
    over: int,
    bucket: str,
) -> Dict[str, Any]:
    return {
        "_id": new_id(),
        "user_id": user_id,
        "user_name": user_name,
        "match_id": match_id,
        "innings": innings,
        "over": over,
        "bucket": bucket,
        "actual_runs": None,
        "actual_bucket": None,
        "points": 0,
        "status": "open",  # open | locked | scored | cancelled
        "created_at": utcnow(),
        "updated_at": utcnow(),
    }


def build_chat_message_doc(
    match_id: str,
    user_id: str,
    user_name: str,
    text: str,
    moderation_status: str = "approved",
    moderation_reason: Optional[str] = None,
) -> Dict[str, Any]:
    return {
        "_id": new_id(),
        "match_id": match_id,
        "user_id": user_id,
        "user_name": user_name,
        "text": text,
        "moderation_status": moderation_status,
        "moderation_reason": moderation_reason,
        "created_at": utcnow(),
    }


def build_innings_summary_doc(
    match_id: str,
    innings: int,
    batting_team: str,
    bowling_team: str,
    final_score: str,
    summary: str,
    highlights: List[str],
    top_scorer: Dict[str, Any],
    best_bowler: Dict[str, Any],
    source: str = "fallback",
) -> Dict[str, Any]:
    return {
        "_id": f"{match_id}:summary:{innings}",
        "match_id": match_id,
        "innings": innings,
        "batting_team": batting_team,
        "bowling_team": bowling_team,
        "final_score": final_score,
        "summary": summary,
        "highlights": highlights[:3],
        "top_scorer": top_scorer,
        "best_bowler": best_bowler,
        "source": source,
        "created_at": utcnow(),
    }

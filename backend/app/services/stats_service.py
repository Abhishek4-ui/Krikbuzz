import asyncio
import time
from collections import defaultdict
from typing import Any, Dict, List, Optional, Tuple

from pymongo import ASCENDING, DESCENDING

from app.database import get_db
from app.models.documents import (
    BALLS_COLLECTION,
    INNINGS_COLLECTION,
    INNINGS_SUMMARIES_COLLECTION,
    MATCHES_COLLECTION,
)
from app.services.seed_service import get_team_batting_order

_snapshot_cache: Dict[str, Tuple[float, Dict[str, Any]]] = {}
SNAPSHOT_CACHE_TTL_SECONDS = 5.0


def invalidate_match_cache(match_id: str) -> None:
    _snapshot_cache.pop(match_id, None)


async def warm_match_cache(match_id: str) -> None:
    """Pre-warm the match snapshot in RAM right after a ball commits so HTTP reads take <1ms."""
    try:
        await build_match_snapshot(match_id, bypass_cache=True)
    except Exception:
        pass


def format_overs(legal_balls: int) -> str:
    return f"{legal_balls // 6}.{legal_balls % 6}"


def compute_run_rate(runs: int, legal_balls: int) -> float:
    if legal_balls <= 0:
        return 0.0
    return round(runs / (legal_balls / 6.0), 2)


def compute_required_run_rate(
    target: Optional[int], total_runs: int, legal_balls: int, max_overs: int
) -> Optional[float]:
    if target is None:
        return None
    remaining_runs = max(target - total_runs, 0)
    remaining_balls = max(max_overs * 6 - legal_balls, 0)
    if remaining_runs == 0:
        return 0.0
    if remaining_balls <= 0:
        return None
    return round(remaining_runs / (remaining_balls / 6.0), 2)


def serialize_ball(ball: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "type": "ball",
        "seq": ball["seq"],
        "matchId": ball["match_id"],
        "innings": ball["innings"],
        "over": ball["over"],
        "ballNumber": ball["ball_number"],
        "batsman": ball["batsman"],
        "nonStriker": ball.get("non_striker"),
        "bowler": ball["bowler"],
        "batRuns": ball["bat_runs"],
        "extras": ball["extras"],
        "extraType": ball.get("extra_type"),
        "runs": ball["total_runs"],
        "totalRuns": ball["total_runs"],
        "isLegal": ball["is_legal"],
        "isWicket": ball["is_wicket"],
        "dismissalType": ball.get("dismissal_type"),
        "score": ball["score"],
        "wickets": ball["wickets"],
        "overs": ball["overs"],
        "commentary": ball.get("commentary"),
        "commentarySource": ball.get("commentary_source", "pending"),
        "createdAt": ball["created_at"].isoformat() if ball.get("created_at") else None,
    }


async def compute_innings_scorecard(
    match_id: str, innings_doc: Dict[str, Any]
) -> Dict[str, Any]:
    db = get_db()
    innings_num = innings_doc["innings_number"]
    balls = await db[BALLS_COLLECTION].find(
        {"match_id": match_id, "innings": innings_num}
    ).sort("seq", ASCENDING).to_list(length=500)

    batting_order = get_team_batting_order(innings_doc["batting_team"])
    bat_stats: Dict[str, Dict[str, Any]] = {}
    bowl_stats: Dict[str, Dict[str, Any]] = {}
    over_runs_map: Dict[int, Dict[str, Any]] = defaultdict(
        lambda: {"over": 0, "runs": 0, "wickets": 0, "legal_balls": 0, "bowler": ""}
    )

    def _ensure_batter(name: str) -> Dict[str, Any]:
        if name not in bat_stats:
            bat_stats[name] = {
                "name": name,
                "runs": 0,
                "balls": 0,
                "fours": 0,
                "sixes": 0,
                "strike_rate": 0.0,
                "is_out": False,
                "dismissal": "not out",
            }
        return bat_stats[name]

    def _ensure_bowler(name: str) -> Dict[str, Any]:
        if name not in bowl_stats:
            bowl_stats[name] = {
                "name": name,
                "legal_balls": 0,
                "overs": "0.0",
                "maidens": 0,
                "runs": 0,
                "wickets": 0,
                "economy": 0.0,
            }
        return bowl_stats[name]

    # Seed current openers so even at 0 balls the scoreboard has active players
    if innings_doc.get("striker"):
        _ensure_batter(innings_doc["striker"])
    if innings_doc.get("non_striker"):
        _ensure_batter(innings_doc["non_striker"])
    if innings_doc.get("current_bowler"):
        _ensure_bowler(innings_doc["current_bowler"])

    fours_total = 0
    sixes_total = 0

    for b in balls:
        batter = _ensure_batter(b["batsman"])
        if b.get("non_striker"):
            _ensure_batter(b["non_striker"])
        bowler = _ensure_bowler(b["bowler"])

        bat_runs = int(b["bat_runs"])
        total_runs = int(b["total_runs"])
        extra_type = b.get("extra_type")
        is_legal = bool(b["is_legal"])
        is_wicket = bool(b["is_wicket"])

        # Batter stats: wides don't count as ball faced
        if extra_type != "wide":
            batter["balls"] += 1
        batter["runs"] += bat_runs
        if bat_runs == 4:
            batter["fours"] += 1
            fours_total += 1
        elif bat_runs == 6:
            batter["sixes"] += 1
            sixes_total += 1
        if is_wicket:
            batter["is_out"] = True
            dismissal_type = b.get("dismissal_type") or "out"
            batter["dismissal"] = f"{dismissal_type} b {b['bowler']}"

        # Bowler stats
        if is_legal:
            bowler["legal_balls"] += 1
        if extra_type not in ("bye", "legbye"):
            bowler["runs"] += total_runs
        if is_wicket and b.get("dismissal_type") != "run out":
            bowler["wickets"] += 1

        # Over aggregation
        ov = int(b["over"])
        ov_entry = over_runs_map[ov]
        ov_entry["over"] = ov
        ov_entry["runs"] += total_runs
        ov_entry["bowler"] = b["bowler"]
        if is_legal:
            ov_entry["legal_balls"] += 1
        if is_wicket:
            ov_entry["wickets"] += 1

    # Compute maidens
    for ov_entry in over_runs_map.values():
        if ov_entry["legal_balls"] == 6 and ov_entry["runs"] == 0 and ov_entry["bowler"] in bowl_stats:
            bowl_stats[ov_entry["bowler"]]["maidens"] += 1

    # Finalize strike rates & economies
    for st in bat_stats.values():
        st["strike_rate"] = round((st["runs"] / st["balls"]) * 100, 2) if st["balls"] > 0 else 0.0
    for st in bowl_stats.values():
        st["overs"] = format_overs(st["legal_balls"])
        st["economy"] = compute_run_rate(st["runs"], st["legal_balls"])

    # Order batters by team batting order
    ordered_batters = []
    seen = set()
    for name in batting_order:
        if name in bat_stats:
            ordered_batters.append(bat_stats[name])
            seen.add(name)
    for name, st in bat_stats.items():
        if name not in seen:
            ordered_batters.append(st)

    remaining_batsmen = [name for name in batting_order if name not in bat_stats]

    # Over-by-over & cumulative chart series
    overs_series = []
    cum_runs = 0
    for ov in sorted(over_runs_map.keys()):
        entry = over_runs_map[ov]
        cum_runs += entry["runs"]
        overs_series.append(
            {
                "over": ov,
                "runs": entry["runs"],
                "wickets": entry["wickets"],
                "cumulative_runs": cum_runs,
                "run_rate": round(cum_runs / ov, 2) if ov > 0 else 0.0,
            }
        )

    last_six = [serialize_ball(b) for b in balls[-6:]]

    return {
        "innings_number": innings_num,
        "cycle": innings_doc.get("cycle", 1),
        "cycle_innings": innings_doc.get("cycle_innings", 1),
        "batting_team": innings_doc["batting_team"],
        "bowling_team": innings_doc["bowling_team"],
        "total_runs": innings_doc["total_runs"],
        "wickets": innings_doc["wickets"],
        "legal_balls": innings_doc["legal_balls"],
        "overs": format_overs(innings_doc["legal_balls"]),
        "run_rate": compute_run_rate(innings_doc["total_runs"], innings_doc["legal_balls"]),
        "target": innings_doc.get("target"),
        "status": innings_doc["status"],
        "extras": innings_doc.get("extras", {"wides": 0, "noballs": 0, "byes": 0, "legbyes": 0, "total": 0}),
        "fall_of_wickets": innings_doc.get("fall_of_wickets", []),
        "current_partnership": innings_doc.get("current_partnership", {"runs": 0, "balls": 0}),
        "striker": innings_doc.get("striker"),
        "non_striker": innings_doc.get("non_striker"),
        "current_bowler": innings_doc.get("current_bowler"),
        "batting": ordered_batters,
        "bowling": list(bowl_stats.values()),
        "remaining_batsmen": remaining_batsmen,
        "fours_total": fours_total,
        "sixes_total": sixes_total,
        "boundaries_total": fours_total + sixes_total,
        "overs_series": overs_series,
        "last_six": last_six,
    }


async def build_match_snapshot(match_id: str, bypass_cache: bool = False) -> Optional[Dict[str, Any]]:
    now = time.monotonic()
    if not bypass_cache:
        cached = _snapshot_cache.get(match_id)
        if cached is not None and (now - cached[0]) < SNAPSHOT_CACHE_TTL_SECONDS:
            return cached[1]

    db = get_db()
    match_doc = await db[MATCHES_COLLECTION].find_one({"_id": match_id})
    if match_doc is None:
        return None

    current_innings_num = match_doc.get("current_innings", 1)
    current_cycle = match_doc.get("current_cycle", 1)

    # Fetch cycle innings and innings summaries concurrently
    cycle_innings_docs, summaries = await asyncio.gather(
        db[INNINGS_COLLECTION]
        .find({"match_id": match_id, "cycle": current_cycle})
        .sort("innings_number", ASCENDING)
        .to_list(length=5),
        db[INNINGS_SUMMARIES_COLLECTION]
        .find({"match_id": match_id})
        .sort("innings", DESCENDING)
        .limit(4)
        .to_list(length=4),
    )

    current_innings_doc = None
    for doc in cycle_innings_docs:
        if doc["innings_number"] == current_innings_num:
            current_innings_doc = doc
            break
    if current_innings_doc is None and cycle_innings_docs:
        current_innings_doc = cycle_innings_docs[-1]

    # Compute all cycle innings scorecards concurrently
    scorecards = list(
        await asyncio.gather(
            *(compute_innings_scorecard(match_id, doc) for doc in cycle_innings_docs)
        )
    )
    current_scorecard = None
    for doc, sc in zip(cycle_innings_docs, scorecards):
        if current_innings_doc and doc["innings_number"] == current_innings_doc["innings_number"]:
            current_scorecard = sc

    max_overs = match_doc.get("max_overs", 20)
    legal_balls = current_innings_doc["legal_balls"] if current_innings_doc else 0
    total_runs = current_innings_doc["total_runs"] if current_innings_doc else 0
    wickets = current_innings_doc["wickets"] if current_innings_doc else 0
    target = current_innings_doc.get("target") if current_innings_doc else None

    active_batsmen = []
    current_bowler_stats = None
    if current_scorecard:
        for b in current_scorecard["batting"]:
            if b["name"] in (current_scorecard["striker"], current_scorecard["non_striker"]):
                active_batsmen.append(
                    {**b, "on_strike": b["name"] == current_scorecard["striker"]}
                )
        for bw in current_scorecard["bowling"]:
            if bw["name"] == current_scorecard["current_bowler"]:
                current_bowler_stats = bw
                break

    current_over_in_progress = (legal_balls // 6) + 1
    balls_in_current_over = await db[BALLS_COLLECTION].count_documents(
        {
            "match_id": match_id,
            "innings": current_innings_num,
            "over": current_over_in_progress,
        }
    )
    upcoming_prediction_over = (
        current_over_in_progress + 1
        if balls_in_current_over > 0
        else current_over_in_progress
    )

    serialized_summaries = [
        {
            "id": s["_id"],
            "match_id": s["match_id"],
            "innings": s["innings"],
            "batting_team": s["batting_team"],
            "bowling_team": s["bowling_team"],
            "final_score": s["final_score"],
            "summary": s["summary"],
            "highlights": s["highlights"],
            "top_scorer": s["top_scorer"],
            "best_bowler": s["best_bowler"],
            "source": s.get("source", "fallback"),
            "created_at": s["created_at"].isoformat() if s.get("created_at") else None,
        }
        for s in summaries
    ]

    snapshot = {
        "id": match_doc["_id"],
        "team_a": match_doc["team_a"],
        "team_b": match_doc["team_b"],
        "team_a_short": match_doc.get("team_a_short", match_doc["team_a"][:3].upper()),
        "team_b_short": match_doc.get("team_b_short", match_doc["team_b"][:3].upper()),
        "format": match_doc.get("format", "T20"),
        "max_overs": max_overs,
        "venue": match_doc.get("venue", "Krikbuzz Arena"),
        "status": match_doc["status"],
        "current_innings": current_innings_num,
        "current_cycle": current_cycle,
        "current_sequence": match_doc.get("current_sequence", 0),
        "batting_team": current_innings_doc["batting_team"] if current_innings_doc else match_doc["team_a"],
        "bowling_team": current_innings_doc["bowling_team"] if current_innings_doc else match_doc["team_b"],
        "score": total_runs,
        "wickets": wickets,
        "legal_balls": legal_balls,
        "overs": format_overs(legal_balls),
        "run_rate": compute_run_rate(total_runs, legal_balls),
        "target": target,
        "required_run_rate": compute_required_run_rate(target, total_runs, legal_balls, max_overs),
        "result_summary": match_doc.get("result_summary"),
        "active_batsmen": active_batsmen,
        "current_bowler": current_bowler_stats,
        "last_six": current_scorecard["last_six"] if current_scorecard else [],
        "upcoming_prediction_over": upcoming_prediction_over,
        "scorecards": scorecards,
        "innings_summaries": serialized_summaries,
    }
    _snapshot_cache[match_id] = (time.monotonic(), snapshot)
    return snapshot

import asyncio
import logging
import random
import time
from typing import Any, Dict, Optional, Tuple

from pymongo import ReturnDocument
from pymongo.asynchronous.client_session import AsyncClientSession

from app.ai.gemini_service import ai_service
from app.config import get_settings
from app.database import get_db, mongo_manager
from app.models.documents import (
    BALLS_COLLECTION,
    INNINGS_COLLECTION,
    INNINGS_SUMMARIES_COLLECTION,
    MATCHES_COLLECTION,
    build_ball_doc,
    build_innings_doc,
    build_innings_summary_doc,
    utcnow,
)
from app.services.prediction_service import (
    cancel_incomplete_over_predictions,
    get_leaderboard,
    lock_over_predictions,
    settle_over_predictions,
)
from app.services.seed_service import (
    TEAM_A_NAME,
    TEAM_B_NAME,
    get_team_batting_order,
    get_team_bowlers,
)
from app.services.stats_service import (
    compute_innings_scorecard,
    format_overs,
    invalidate_match_cache,
    serialize_ball,
    warm_match_cache,
)
from app.utils.locks import get_match_lock
from app.utils.redis_client import redis_manager
from app.websocket.manager import ws_manager

logger = logging.getLogger(__name__)


class CommentaryQueueWorker:
    """Bounded async background queue so AI commentary never blocks simulator or WebSocket fan-out."""

    def __init__(self, maxsize: int = 200) -> None:
        self._queue: Optional[asyncio.Queue] = None
        self._task: Optional[asyncio.Task] = None
        self._maxsize = maxsize

    def start(self) -> None:
        if self._task is not None and not self._task.done():
            return
        self._queue = asyncio.Queue(maxsize=self._maxsize)
        self._task = asyncio.create_task(self._worker())

    async def stop(self) -> None:
        if self._task is not None:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
            self._task = None
        self._queue = None

    def enqueue(self, match_id: str, ball_doc: Dict[str, Any]) -> None:
        if self._queue is None or self._task is None or self._task.done():
            asyncio.create_task(_async_commentary_task(match_id, ball_doc))
            return
        try:
            self._queue.put_nowait((match_id, ball_doc))
        except asyncio.QueueFull:
            logger.warning("Commentary queue full; dropping oldest queued item.")
            try:
                self._queue.get_nowait()
                self._queue.put_nowait((match_id, ball_doc))
            except Exception:
                pass

    async def _worker(self) -> None:
        assert self._queue is not None
        while True:
            match_id, ball_doc = await self._queue.get()
            try:
                await _async_commentary_task(match_id, ball_doc)
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                logger.warning("Commentary worker error: %s", exc)


commentary_worker = CommentaryQueueWorker()

DISMISSAL_TYPES = ["bowled", "caught", "lbw", "run out", "stumped"]

# Realistic T20 outcome weights
OUTCOME_WEIGHTS = [
    ("dot", 30),
    ("single", 28),
    ("double", 11),
    ("triple", 2),
    ("four", 12),
    ("six", 6),
    ("wicket", 5),
    ("wide", 4),
    ("noball", 2),
]


def choose_outcome(forced_outcome: Optional[str] = None) -> Dict[str, Any]:
    if forced_outcome:
        kind = forced_outcome
    else:
        kinds = [k for k, _ in OUTCOME_WEIGHTS]
        weights = [w for _, w in OUTCOME_WEIGHTS]
        kind = random.choices(kinds, weights=weights, k=1)[0]

    if kind == "dot":
        return {"bat_runs": 0, "extras": 0, "extra_type": None, "is_legal": True, "is_wicket": False, "dismissal_type": None}
    if kind == "single":
        return {"bat_runs": 1, "extras": 0, "extra_type": None, "is_legal": True, "is_wicket": False, "dismissal_type": None}
    if kind == "double":
        return {"bat_runs": 2, "extras": 0, "extra_type": None, "is_legal": True, "is_wicket": False, "dismissal_type": None}
    if kind == "triple":
        return {"bat_runs": 3, "extras": 0, "extra_type": None, "is_legal": True, "is_wicket": False, "dismissal_type": None}
    if kind == "four":
        return {"bat_runs": 4, "extras": 0, "extra_type": None, "is_legal": True, "is_wicket": False, "dismissal_type": None}
    if kind == "six":
        return {"bat_runs": 6, "extras": 0, "extra_type": None, "is_legal": True, "is_wicket": False, "dismissal_type": None}
    if kind == "wicket":
        return {
            "bat_runs": 0,
            "extras": 0,
            "extra_type": None,
            "is_legal": True,
            "is_wicket": True,
            "dismissal_type": random.choice(DISMISSAL_TYPES),
        }
    if kind == "wide":
        return {"bat_runs": 0, "extras": 1, "extra_type": "wide", "is_legal": False, "is_wicket": False, "dismissal_type": None}
    if kind == "noball":
        bat_off_nb = random.choices([0, 1, 4], weights=[60, 25, 15], k=1)[0]
        return {"bat_runs": bat_off_nb, "extras": 1, "extra_type": "noball", "is_legal": False, "is_wicket": False, "dismissal_type": None}
    return {"bat_runs": 0, "extras": 0, "extra_type": None, "is_legal": True, "is_wicket": False, "dismissal_type": None}


async def _async_commentary_task(match_id: str, ball_doc: Dict[str, Any]) -> None:
    """M6(A): Generate commentary asynchronously without blocking live ball broadcast."""
    try:
        commentary, source = await ai_service.generate_commentary(ball_doc)
        db = get_db()
        await db[BALLS_COLLECTION].update_one(
            {"_id": ball_doc["_id"]},
            {"$set": {"commentary": commentary, "commentary_source": source}},
        )
        await ws_manager.publish_event(
            match_id,
            {
                "type": "commentary",
                "matchId": match_id,
                "seq": ball_doc["seq"],
                "innings": ball_doc["innings"],
                "over": ball_doc["over"],
                "commentary": commentary,
                "source": source,
            },
        )
    except Exception as exc:
        logger.warning("Async commentary task error for seq %s: %s", ball_doc.get("seq"), exc)


async def _async_innings_summary_task(match_id: str, completed_innings_doc: Dict[str, Any]) -> None:
    """G2: Generate and persist AI innings summary with 3 highlights and broadcast."""
    try:
        scorecard = await compute_innings_scorecard(match_id, completed_innings_doc)
        generated = await ai_service.generate_innings_summary(scorecard)
        summary_doc = build_innings_summary_doc(
            match_id=match_id,
            innings=completed_innings_doc["innings_number"],
            batting_team=completed_innings_doc["batting_team"],
            bowling_team=completed_innings_doc["bowling_team"],
            final_score=generated["final_score"],
            summary=generated["summary"],
            highlights=generated["highlights"],
            top_scorer=generated["top_scorer"],
            best_bowler=generated["best_bowler"],
            source=generated["source"],
        )
        db = get_db()
        await db[INNINGS_SUMMARIES_COLLECTION].update_one(
            {"_id": summary_doc["_id"]},
            {"$set": summary_doc},
            upsert=True,
        )
        await ws_manager.publish_event(
            match_id,
            {
                "type": "innings_summary",
                "matchId": match_id,
                "innings": summary_doc["innings"],
                "batting_team": summary_doc["batting_team"],
                "bowling_team": summary_doc["bowling_team"],
                "final_score": summary_doc["final_score"],
                "summary": summary_doc["summary"],
                "highlights": summary_doc["highlights"],
                "top_scorer": summary_doc["top_scorer"],
                "best_bowler": summary_doc["best_bowler"],
                "source": summary_doc["source"],
            },
        )
    except Exception as exc:
        logger.warning("Async innings summary error: %s", exc)


async def _async_leaderboard_broadcast(match_id: str) -> None:
    try:
        lb = await get_leaderboard(match_id)
        await ws_manager.publish_event(
            match_id,
            {
                "type": "leaderboard",
                "matchId": match_id,
                "entries": lb["entries"][:20],
                "total": lb["total"],
            },
        )
    except Exception as exc:
        logger.warning("Leaderboard broadcast error: %s", exc)


async def simulate_one_delivery(
    match_id: str = "demo",
    forced_outcome: Optional[str] = None,
    schedule_background_tasks: bool = True,
) -> Dict[str, Any]:
    """
    Transactional cricket delivery generator.
    1. Strictly increasing integer seq persisted in MongoDB.
    2. Accurate cricket rules (6 legal balls/over, wides/noballs illegal, strike rotation,
       bowler rotation, wickets, target chase, auto cycle transition).
    3. Locks over predictions on first delivery, settles on over completion, cancels incomplete overs.
    4. Broadcasts ball event AFTER successful commit.
    5. Schedules non-blocking async AI commentary & innings summary.
    """
    db = get_db()
    outcome = choose_outcome(forced_outcome)

    result_holder: Dict[str, Any] = {}

    async def _txn(session: Optional[AsyncClientSession]) -> Dict[str, Any]:
        # Atomically claim next strictly increasing sequence number
        match_doc = await db[MATCHES_COLLECTION].find_one_and_update(
            {"_id": match_id},
            {"$inc": {"current_sequence": 1}, "$set": {"updated_at": utcnow()}},
            return_document=ReturnDocument.AFTER,
            session=session,
        )
        if match_doc is None:
            raise ValueError(f"Match '{match_id}' not found")

        seq = int(match_doc["current_sequence"])
        current_innings_num = int(match_doc["current_innings"])
        current_cycle = int(match_doc.get("current_cycle", 1))
        max_overs = int(match_doc.get("max_overs", 20))

        inn_doc = await db[INNINGS_COLLECTION].find_one(
            {"match_id": match_id, "innings_number": current_innings_num},
            session=session,
        )
        if inn_doc is None or inn_doc.get("status") != "in_progress":
            # Ensure a live innings exists
            batters = get_team_batting_order(match_doc["team_a"])
            bowlers = get_team_bowlers(match_doc["team_b"])
            inn_doc = build_innings_doc(
                match_id=match_id,
                innings_number=current_innings_num,
                cycle=current_cycle,
                cycle_innings=1,
                batting_team=match_doc["team_a"],
                bowling_team=match_doc["team_b"],
                striker=batters[0],
                non_striker=batters[1],
                current_bowler=bowlers[0],
            )
            await db[INNINGS_COLLECTION].insert_one(inn_doc, session=session)

        bat_runs = int(outcome["bat_runs"])
        extras = int(outcome["extras"])
        extra_type = outcome["extra_type"]
        total_runs = bat_runs + extras
        is_legal = bool(outcome["is_legal"])
        is_wicket = bool(outcome["is_wicket"])
        dismissal_type = outcome["dismissal_type"]

        prev_legal_balls = int(inn_doc["legal_balls"])
        over_number = (prev_legal_balls // 6) + 1  # 1-based over number
        new_legal_balls = prev_legal_balls + (1 if is_legal else 0)
        ball_in_over = ((new_legal_balls - 1) % 6) + 1 if is_legal else (prev_legal_balls % 6) + 1

        new_total_runs = int(inn_doc["total_runs"]) + total_runs
        new_wickets = int(inn_doc["wickets"]) + (1 if is_wicket else 0)
        overs_str = format_overs(new_legal_balls)

        striker = inn_doc["striker"]
        non_striker = inn_doc["non_striker"]
        current_bowler = inn_doc["current_bowler"]
        next_batter_index = int(inn_doc.get("next_batter_index", 2))
        bowler_index = int(inn_doc.get("bowler_index", 0))

        # Update extras breakdown
        extras_dict = dict(inn_doc.get("extras", {"wides": 0, "noballs": 0, "byes": 0, "legbyes": 0, "total": 0}))
        if extra_type == "wide":
            extras_dict["wides"] = extras_dict.get("wides", 0) + extras
        elif extra_type == "noball":
            extras_dict["noballs"] = extras_dict.get("noballs", 0) + extras
        extras_dict["total"] = extras_dict.get("total", 0) + extras

        # Update partnership & fall of wickets
        partnership = dict(inn_doc.get("current_partnership", {"runs": 0, "balls": 0}))
        fow = list(inn_doc.get("fall_of_wickets", []))

        batting_order = get_team_batting_order(inn_doc["batting_team"])
        bowlers = get_team_bowlers(inn_doc["bowling_team"])

        new_striker = striker
        new_non_striker = non_striker

        if is_wicket:
            fow.append(
                {
                    "wicket": new_wickets,
                    "score": new_total_runs,
                    "overs": overs_str,
                    "batsman": striker,
                    "dismissal": dismissal_type,
                }
            )
            partnership = {"runs": 0, "balls": 0}
            if next_batter_index < len(batting_order):
                new_striker = batting_order[next_batter_index]
                next_batter_index += 1
        else:
            partnership["runs"] = partnership.get("runs", 0) + total_runs
            if is_legal:
                partnership["balls"] = partnership.get("balls", 0) + 1
            # Rotate strike on odd bat runs
            if bat_runs % 2 == 1:
                new_striker, new_non_striker = new_non_striker, new_striker

        over_completed = is_legal and (new_legal_balls % 6 == 0)
        new_bowler = current_bowler
        if over_completed:
            # Rotate strike at end of over & change bowler
            new_striker, new_non_striker = new_non_striker, new_striker
            bowler_index = (bowler_index + 1) % len(bowlers)
            new_bowler = bowlers[bowler_index]

        # Check innings completion conditions
        target = inn_doc.get("target")
        target_chased = target is not None and new_total_runs >= target
        all_out = new_wickets >= 10
        overs_exhausted = new_legal_balls >= max_overs * 6
        innings_ended = target_chased or all_out or overs_exhausted

        # Insert ball record
        ball_doc = build_ball_doc(
            match_id=match_id,
            seq=seq,
            innings=current_innings_num,
            over=over_number,
            ball_number=ball_in_over,
            batsman=striker,
            non_striker=non_striker,
            bowler=current_bowler,
            bat_runs=bat_runs,
            extras=extras,
            extra_type=extra_type,
            total_runs=total_runs,
            is_legal=is_legal,
            is_wicket=is_wicket,
            dismissal_type=dismissal_type,
            score=new_total_runs,
            wickets=new_wickets,
            overs=overs_str,
            commentary=None,
            commentary_source="pending",
        )
        await db[BALLS_COLLECTION].insert_one(ball_doc, session=session)

        # Update current innings atomically
        inn_update = {
            "total_runs": new_total_runs,
            "wickets": new_wickets,
            "legal_balls": new_legal_balls,
            "extras": extras_dict,
            "striker": new_striker,
            "non_striker": new_non_striker,
            "current_bowler": new_bowler,
            "next_batter_index": next_batter_index,
            "bowler_index": bowler_index,
            "fall_of_wickets": fow,
            "current_partnership": partnership,
            "status": "completed" if innings_ended else "in_progress",
            "updated_at": utcnow(),
        }
        updated_inn_doc = await db[INNINGS_COLLECTION].find_one_and_update(
            {"_id": inn_doc["_id"]},
            {"$set": inn_update},
            return_document=ReturnDocument.AFTER,
            session=session,
        )

        # Prediction lifecycle:
        # 1. Lock predictions on first delivery of over (including wides/no-balls)
        await lock_over_predictions(match_id, current_innings_num, over_number, session=session)

        # 2. Settle predictions if over completed
        predictions_settled = 0
        if over_completed:
            predictions_settled = await settle_over_predictions(
                match_id, current_innings_num, over_number, session=session
            )
        elif innings_ended:
            # Incomplete over when innings ends -> cancel predictions for this incomplete over
            await cancel_incomplete_over_predictions(
                match_id, current_innings_num, over_number, session=session
            )

        match_status_event = None
        if innings_ended:
            # Globally increasing innings_number so demo match cycles never collide
            next_innings_num = current_innings_num + 1
            cycle_innings = int(inn_doc.get("cycle_innings", 1))

            if cycle_innings == 1:
                # Transition to 2nd innings of the same match cycle
                next_target = new_total_runs + 1
                next_batting = inn_doc["bowling_team"]
                next_bowling = inn_doc["batting_team"]
                next_batters = get_team_batting_order(next_batting)
                next_bowlers = get_team_bowlers(next_bowling)
                new_inn = build_innings_doc(
                    match_id=match_id,
                    innings_number=next_innings_num,
                    cycle=current_cycle,
                    cycle_innings=2,
                    batting_team=next_batting,
                    bowling_team=next_bowling,
                    striker=next_batters[0],
                    non_striker=next_batters[1],
                    current_bowler=next_bowlers[0],
                    target=next_target,
                )
                await db[INNINGS_COLLECTION].insert_one(new_inn, session=session)
                result_summary = f"{next_batting} need {next_target} runs to win"
                await db[MATCHES_COLLECTION].update_one(
                    {"_id": match_id},
                    {
                        "$set": {
                            "current_innings": next_innings_num,
                            "target": next_target,
                            "result_summary": result_summary,
                            "status": "live",
                            "updated_at": utcnow(),
                        }
                    },
                    session=session,
                )
                match_status_event = {
                    "type": "match_status",
                    "matchId": match_id,
                    "status": "innings_break",
                    "current_innings": next_innings_num,
                    "target": next_target,
                    "message": result_summary,
                }
            else:
                # Match completed -> automatically start next cycle!
                if target_chased:
                    winner = inn_doc["batting_team"]
                    result_summary = f"{winner} won by {10 - new_wickets} wickets (Cycle {current_cycle})"
                elif target is not None and new_total_runs == target - 1:
                    result_summary = f"Match Tied! (Cycle {current_cycle})"
                else:
                    winner = inn_doc["bowling_team"]
                    margin = (target - 1 - new_total_runs) if target else 0
                    result_summary = f"{winner} won by {margin} runs (Cycle {current_cycle})"

                next_cycle = current_cycle + 1
                # Alternate who bats first each cycle
                if next_cycle % 2 == 1:
                    first_bat, first_bowl = match_doc["team_a"], match_doc["team_b"]
                else:
                    first_bat, first_bowl = match_doc["team_b"], match_doc["team_a"]

                next_batters = get_team_batting_order(first_bat)
                next_bowlers = get_team_bowlers(first_bowl)
                new_inn = build_innings_doc(
                    match_id=match_id,
                    innings_number=next_innings_num,
                    cycle=next_cycle,
                    cycle_innings=1,
                    batting_team=first_bat,
                    bowling_team=first_bowl,
                    striker=next_batters[0],
                    non_striker=next_batters[1],
                    current_bowler=next_bowlers[0],
                    target=None,
                )
                await db[INNINGS_COLLECTION].insert_one(new_inn, session=session)
                await db[MATCHES_COLLECTION].update_one(
                    {"_id": match_id},
                    {
                        "$set": {
                            "current_innings": next_innings_num,
                            "current_cycle": next_cycle,
                            "target": None,
                            "result_summary": result_summary,
                            "status": "live",
                            "updated_at": utcnow(),
                        }
                    },
                    session=session,
                )
                match_status_event = {
                    "type": "match_status",
                    "matchId": match_id,
                    "status": "new_cycle",
                    "current_cycle": next_cycle,
                    "current_innings": next_innings_num,
                    "message": result_summary,
                }

        return {
            "ball_doc": ball_doc,
            "ball_event": serialize_ball(ball_doc),
            "over_completed": over_completed,
            "predictions_settled": predictions_settled,
            "innings_ended": innings_ended,
            "completed_innings_doc": updated_inn_doc if innings_ended else None,
            "match_status_event": match_status_event,
        }

    async with get_match_lock(match_id):
        result_holder = await mongo_manager.run_transaction(_txn)

    invalidate_match_cache(match_id)

    # Stamp exact post-commit server timestamp (ms) for skew-free broadcast latency measurement
    result_holder["ball_event"]["serverTsMs"] = int(time.time() * 1000)

    # Broadcast AFTER DB commit
    await ws_manager.publish_event(match_id, result_holder["ball_event"])

    if result_holder.get("match_status_event"):
        await ws_manager.publish_event(match_id, result_holder["match_status_event"])

    if schedule_background_tasks:
        # Pre-warm RAM snapshot asynchronously so incoming fan HTTP requests never wait on MongoDB Atlas
        asyncio.create_task(warm_match_cache(match_id))
        # Non-blocking async AI commentary via bounded worker queue (M6A)
        commentary_worker.enqueue(match_id, result_holder["ball_doc"])

        # Broadcast updated leaderboard when predictions settle
        if result_holder["over_completed"] and result_holder["predictions_settled"] > 0:
            asyncio.create_task(_async_leaderboard_broadcast(match_id))

        # AI Innings Summary (G2)
        if result_holder["innings_ended"] and result_holder["completed_innings_doc"]:
            asyncio.create_task(
                _async_innings_summary_task(match_id, result_holder["completed_innings_doc"])
            )

    return result_holder["ball_event"]


class SimulatorRunner:
    """
    Continuous always-live cricket simulator with Redis leader election (G1).
    Only one backend instance generates deliveries when scaled horizontally.
    """

    LOCK_KEY = "krikbuzz:simulator:leader:demo"

    def __init__(self) -> None:
        self._task: Optional[asyncio.Task] = None
        self._running: bool = False
        self.is_leader: bool = False
        self.deliveries_generated: int = 0

    @property
    def running(self) -> bool:
        return self._running and self._task is not None and not self._task.done()

    def start(self) -> None:
        settings = get_settings()
        if not settings.SIMULATOR_ENABLED:
            logger.info("Simulator disabled by configuration.")
            return
        if self.running:
            return
        self._running = True
        self._task = asyncio.create_task(self._loop())
        logger.info("Always-live simulator loop started (interval=%.1fs)", settings.SIMULATOR_INTERVAL_SECONDS)

    async def stop(self) -> None:
        self._running = False
        if self._task is not None:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
            self._task = None
        if self.is_leader:
            await redis_manager.release_leader_lock(self.LOCK_KEY)
            self.is_leader = False

    async def _loop(self) -> None:
        settings = get_settings()
        interval = max(0.5, min(float(settings.SIMULATOR_INTERVAL_SECONDS), 2.8))
        while self._running:
            try:
                self.is_leader = await redis_manager.acquire_leader_lock(
                    self.LOCK_KEY, ttl_seconds=max(6, int(interval * 3))
                )
                if self.is_leader:
                    await simulate_one_delivery("demo", schedule_background_tasks=True)
                    self.deliveries_generated += 1
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                logger.error("Simulator tick failed: %s", exc)
            await asyncio.sleep(interval)


simulator_runner = SimulatorRunner()

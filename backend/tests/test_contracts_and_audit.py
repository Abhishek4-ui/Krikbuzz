import asyncio
from datetime import timedelta
from unittest.mock import AsyncMock, patch
import pytest
from httpx import ASGITransport, AsyncClient

from app.ai.gemini_service import INSUFFICIENT_DATA_MSG, ai_service
from app.config import get_settings
from app.main import app
from app.models.documents import (
    BALLS_COLLECTION,
    CHAT_MESSAGES_COLLECTION,
    INNINGS_COLLECTION,
    MATCHES_COLLECTION,
    PREDICTIONS_COLLECTION,
)
from app.services.prediction_service import calculate_prediction_points
from app.services.stats_service import format_overs
from app.simulator.engine import simulate_one_delivery
from app.utils.redis_client import redis_manager
from app.utils.security import create_access_token


async def _signup(client: AsyncClient, name: str, email: str, extra: dict = None):
    body = {"name": name, "email": email, "password": "StrongPassword123"}
    if extra:
        body.update(extra)
    r = await client.post("/api/auth/signup", json=body)
    assert r.status_code == 201, r.text
    return r.json()["token"], r.json()["user"]


# ------------------------------------------------------------------
# Section 3: JWT Expiration & Role Escalation Prevention
# ------------------------------------------------------------------
@pytest.mark.asyncio
async def test_expired_jwt_and_role_escalation_blocked(clean_db):
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        # Attempting to self-assign admin role on signup is ignored
        tok, user = await _signup(client, "Sneaky Fan", "sneaky@example.com", extra={"role": "admin"})
        assert user["role"] == "fan"

        # Fan cannot access /api/admin/stats
        r_admin_fan = await client.get(
            "/api/admin/stats", headers={"Authorization": f"Bearer {tok}"}
        )
        assert r_admin_fan.status_code == 403

        # Expired token is rejected with HTTP 401
        expired_tok = create_access_token(
            user_id=user["id"],
            email=user["email"],
            name=user["name"],
            role="fan",
            expires_delta=timedelta(seconds=-10),
        )
        r_exp = await client.get(
            "/api/auth/me", headers={"Authorization": f"Bearer {expired_tok}"}
        )
        assert r_exp.status_code == 401


# ------------------------------------------------------------------
# Section 4: Raw Balls Recalculation vs Scoreboard & Target Chase
# ------------------------------------------------------------------
@pytest.mark.asyncio
async def test_scoreboard_matches_raw_balls_and_target_chase(clean_db):
    # Configure 1-over match to test full innings transition and target chase rapidly
    await clean_db[MATCHES_COLLECTION].update_one({"_id": "demo"}, {"$set": {"max_overs": 1}})

    # Innings 1: wide (1) + four (4) + six (6) + dot (0) + single (1) + double (2) + wicket (0) = 14/1 in 1.0 ov
    seq_outcomes = ["wide", "four", "six", "dot", "single", "double", "wicket"]
    for o in seq_outcomes:
        await simulate_one_delivery("demo", forced_outcome=o, schedule_background_tasks=False)

    # Verify innings 1 persisted stats match raw ball recalculation
    inn1_balls = await clean_db[BALLS_COLLECTION].find({"match_id": "demo", "innings": 1}).to_list(length=100)
    calc_runs = sum(b["total_runs"] for b in inn1_balls)
    calc_wickets = sum(1 for b in inn1_balls if b["is_wicket"])
    calc_legal = sum(1 for b in inn1_balls if b["is_legal"])
    inn1_doc = await clean_db[INNINGS_COLLECTION].find_one({"match_id": "demo", "innings_number": 1})

    assert calc_runs == 14 == inn1_doc["total_runs"]
    assert calc_wickets == 1 == inn1_doc["wickets"]
    assert calc_legal == 6 == inn1_doc["legal_balls"]
    assert format_overs(calc_legal) == "1.0"
    assert inn1_doc["status"] == "completed"

    # Match should now be in innings 2 chasing target 15
    match_doc = await clean_db[MATCHES_COLLECTION].find_one({"_id": "demo"})
    assert match_doc["current_innings"] == 2
    assert match_doc["target"] == 15

    # Innings 2: chase target 15 in 3 sixes (18 runs) -> ends innings 2 & starts Cycle 2 (innings 3)
    for _ in range(3):
        await simulate_one_delivery("demo", forced_outcome="six", schedule_background_tasks=False)

    match_after = await clean_db[MATCHES_COLLECTION].find_one({"_id": "demo"})
    assert match_after["current_cycle"] == 2
    assert match_after["current_innings"] == 3
    assert match_after["current_sequence"] == 10  # Never resets!


# ------------------------------------------------------------------
# Section 6: All 9 Prediction Combinations & Concurrent Race Tests
# ------------------------------------------------------------------
@pytest.mark.asyncio
async def test_all_9_prediction_combinations_and_races(clean_db):
    expected_matrix = {
        ("0-5", "0-5"): 10,
        ("0-5", "6-10"): 3,
        ("0-5", "11+"): 0,
        ("6-10", "0-5"): 3,
        ("6-10", "6-10"): 10,
        ("6-10", "11+"): 3,
        ("11+", "0-5"): 0,
        ("11+", "6-10"): 3,
        ("11+", "11+"): 10,
    }
    for (pred, actual), pts in expected_matrix.items():
        assert calculate_prediction_points(pred, actual) == pts

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        tok, user = await _signup(client, "Racer", "racer@example.com")

        # Concurrent duplicate submissions by same user for over 1 -> exactly 1 succeeds (201), rest 409
        async def _submit():
            return await client.post(
                "/api/matches/demo/predictions",
                json={"innings": 1, "over": 1, "bucket": "6-10"},
                headers={"Authorization": f"Bearer {tok}"},
            )

        resps = await asyncio.gather(_submit(), _submit(), _submit())
        codes = sorted(r.status_code for r in resps)
        assert codes == [201, 409, 409]

        # Concurrent race between User 2 submitting prediction for over 1 AND ball #1 of over 1
        tok2, user2 = await _signup(client, "Racer2", "racer2@example.com")

        async def _submit_u2():
            return await client.post(
                "/api/matches/demo/predictions",
                json={"innings": 1, "over": 1, "bucket": "0-5"},
                headers={"Authorization": f"Bearer {tok2}"},
            )

        r_u2, ball1 = await asyncio.gather(
            _submit_u2(),
            simulate_one_delivery("demo", forced_outcome="single", schedule_background_tasks=False),
        )
        assert ball1["seq"] == 1
        # Either User 2 landed BEFORE ball 1 (201, then locked by ball 1) OR AFTER ball 1 (409)
        if r_u2.status_code == 201:
            p2 = await clean_db[PREDICTIONS_COLLECTION].find_one(
                {"user_id": user2["id"], "match_id": "demo", "innings": 1, "over": 1}
            )
            assert p2["status"] == "locked"
        else:
            assert r_u2.status_code == 409


# ------------------------------------------------------------------
# Section 7: Chat XSS Sanitization, Length Validation & Mocked Gemini Moderation
# ------------------------------------------------------------------
@pytest.mark.asyncio
async def test_chat_xss_length_and_mocked_ai_moderation(clean_db):
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        tok, user = await _signup(client, "XSSFan", "xssfan@example.com")
        await redis_manager.clear_rate_limit(f"rl:chat:demo:{user['id']}")

        # Empty message rejected
        r_empty = await client.post(
            "/api/matches/demo/chat",
            json={"text": "   "},
            headers={"Authorization": f"Bearer {tok}"},
        )
        assert r_empty.status_code == 422

        # Excessively long message (>300 chars) rejected
        r_long = await client.post(
            "/api/matches/demo/chat",
            json={"text": "A" * 305},
            headers={"Authorization": f"Bearer {tok}"},
        )
        assert r_long.status_code == 422

        # XSS payload stripped of HTML tags before persistence
        await redis_manager.clear_rate_limit(f"rl:chat:demo:{user['id']}")
        r_xss = await client.post(
            "/api/matches/demo/chat",
            json={"text": "<script>alert('xss')</script>Go Mumbai!"},
            headers={"Authorization": f"Bearer {tok}"},
        )
        assert r_xss.status_code == 201
        assert "<script>" not in r_xss.json()["message"]["text"]
        assert "Go Mumbai!" in r_xss.json()["message"]["text"]

        # Mocked Gemini moderation rejecting subtle harassment -> HTTP 422
        with patch.object(ai_service, "_get_client", return_value=object()), patch.object(
            ai_service,
            "_call_gemini",
            new=AsyncMock(return_value='{"allowed": false, "reason": "Harassment detected"}'),
        ):
            r_mod = await client.post(
                "/api/matches/demo/chat",
                json={"text": "Subtle targeted harassment message"},
                headers={"Authorization": f"Bearer {tok}"},
            )
            assert r_mod.status_code == 422


# ------------------------------------------------------------------
# Section 8: AI Hallucination Rejection & Timeout Fallback
# ------------------------------------------------------------------
@pytest.mark.asyncio
async def test_ai_hallucination_number_rejection_and_timeout_fallback(clean_db):
    await simulate_one_delivery("demo", forced_outcome="four", schedule_background_tasks=False)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        # Mock Gemini returning a hallucinated score (999 runs) -> must be REJECTED and replaced with deterministic DB answer
        with patch.object(ai_service, "_get_client", return_value=object()), patch.object(
            ai_service,
            "_call_gemini",
            new=AsyncMock(return_value="Mumbai Mavericks are 999/0 with 450 runs by Rohan!"),
        ):
            r = await client.post(
                "/api/matches/demo/ask",
                json={"question": "What is the current score?"},
            )
            assert r.status_code == 200
            ans = r.json()["answer"]
            assert "999" not in ans
            assert "4/0" in ans

        # Mock Gemini timing out (returning None) -> deterministic fallback succeeds cleanly
        with patch.object(ai_service, "_get_client", return_value=object()), patch.object(
            ai_service, "_call_gemini", new=AsyncMock(return_value=None)
        ):
            r_to = await client.post(
                "/api/matches/demo/ask",
                json={"question": "Who is the top scorer?"},
            )
            assert r_to.status_code == 200
            assert "4 runs" in r_to.json()["answer"]

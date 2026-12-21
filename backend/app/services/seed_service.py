import logging
from typing import Dict, List

from app.config import get_settings
from app.database import get_db
from app.models.documents import (
    INNINGS_COLLECTION,
    MATCHES_COLLECTION,
    PLAYERS_COLLECTION,
    USERS_COLLECTION,
    build_innings_doc,
    build_match_doc,
    build_user_doc,
)
from app.utils.security import hash_password

logger = logging.getLogger(__name__)

TEAM_A_NAME = "Mumbai Mavericks"
TEAM_A_SHORT = "MMV"
TEAM_B_NAME = "Bengaluru Blasters"
TEAM_B_SHORT = "BBL"

TEAM_ROSTERS: Dict[str, List[Dict[str, str]]] = {
    TEAM_A_NAME: [
        {"name": "Rohan Sharma", "role": "batsman"},
        {"name": "Ishan Verma", "role": "wicketkeeper"},
        {"name": "Surya Nair", "role": "batsman"},
        {"name": "Tilak Deshmukh", "role": "batsman"},
        {"name": "Hardik Patel", "role": "allrounder"},
        {"name": "Tim Cooper", "role": "allrounder"},
        {"name": "Nehal Kulkarni", "role": "batsman"},
        {"name": "Piyush Rao", "role": "bowler"},
        {"name": "Jasprit Gill", "role": "bowler"},
        {"name": "Gerald Mokoena", "role": "bowler"},
        {"name": "Akash Menon", "role": "bowler"},
    ],
    TEAM_B_NAME: [
        {"name": "Virat Kapoor", "role": "batsman"},
        {"name": "Faf du Toit", "role": "batsman"},
        {"name": "Rajat Joshi", "role": "batsman"},
        {"name": "Glenn Mercer", "role": "allrounder"},
        {"name": "Cameron Reid", "role": "allrounder"},
        {"name": "Dinesh Iyer", "role": "wicketkeeper"},
        {"name": "Mahipal Singh", "role": "allrounder"},
        {"name": "Karn Malhotra", "role": "bowler"},
        {"name": "Mohammed Qureshi", "role": "bowler"},
        {"name": "Yash Thakur", "role": "bowler"},
        {"name": "Lockie Vance", "role": "bowler"},
    ],
}


def get_team_batting_order(team_name: str) -> List[str]:
    roster = TEAM_ROSTERS.get(team_name, [])
    return [p["name"] for p in roster]


def get_team_bowlers(team_name: str) -> List[str]:
    roster = TEAM_ROSTERS.get(team_name, [])
    bowlers = [p["name"] for p in roster if p["role"] in ("bowler", "allrounder")]
    return bowlers[-5:] if len(bowlers) >= 5 else bowlers


async def seed_database() -> Dict[str, str]:
    """Idempotently seed admin user, demo players, demo match, and initial innings."""
    db = get_db()
    settings = get_settings()

    # 1. Seed admin user from env
    admin_email = settings.ADMIN_EMAIL.strip().lower()
    existing_admin = await db[USERS_COLLECTION].find_one({"email": admin_email})
    if existing_admin is None:
        admin_doc = build_user_doc(
            name="Krikbuzz Admin",
            email=admin_email,
            password_hash=hash_password(settings.ADMIN_PASSWORD),
            role="admin",
        )
        await db[USERS_COLLECTION].insert_one(admin_doc)
        logger.info("Seeded admin account: %s", admin_email)
    elif existing_admin.get("role") != "admin":
        await db[USERS_COLLECTION].update_one(
            {"_id": existing_admin["_id"]}, {"$set": {"role": "admin"}}
        )

    # 2. Seed players
    for team_name, players in TEAM_ROSTERS.items():
        for idx, player in enumerate(players):
            await db[PLAYERS_COLLECTION].update_one(
                {"name": player["name"], "team": team_name},
                {
                    "$setOnInsert": {
                        "_id": f"{team_name.lower().replace(' ', '_')}_{idx + 1}",
                        "name": player["name"],
                        "team": team_name,
                        "role": player["role"],
                        "batting_order": idx + 1,
                    }
                },
                upsert=True,
            )

    # 3. Seed demo match (exact ID: 'demo') without overwriting live progress
    existing_match = await db[MATCHES_COLLECTION].find_one({"_id": "demo"})
    if existing_match is None:
        match_doc = build_match_doc(
            match_id="demo",
            team_a=TEAM_A_NAME,
            team_b=TEAM_B_NAME,
            team_a_short=TEAM_A_SHORT,
            team_b_short=TEAM_B_SHORT,
            match_format="T20",
            max_overs=settings.MATCH_OVERS,
            venue="Krikbuzz Arena, Bengaluru",
        )
        await db[MATCHES_COLLECTION].insert_one(match_doc)

        batters = get_team_batting_order(TEAM_A_NAME)
        bowlers = get_team_bowlers(TEAM_B_NAME)
        innings_doc = build_innings_doc(
            match_id="demo",
            innings_number=1,
            cycle=1,
            cycle_innings=1,
            batting_team=TEAM_A_NAME,
            bowling_team=TEAM_B_NAME,
            striker=batters[0],
            non_striker=batters[1],
            current_bowler=bowlers[0],
            next_batter_index=2,
            bowler_index=0,
            target=None,
        )
        await db[INNINGS_COLLECTION].insert_one(innings_doc)
        logger.info("Seeded demo match and initial innings.")
    else:
        # Ensure current innings document exists
        curr_inn_num = existing_match.get("current_innings", 1)
        curr_inn = await db[INNINGS_COLLECTION].find_one(
            {"match_id": "demo", "innings_number": curr_inn_num}
        )
        if curr_inn is None:
            batters = get_team_batting_order(TEAM_A_NAME)
            bowlers = get_team_bowlers(TEAM_B_NAME)
            innings_doc = build_innings_doc(
                match_id="demo",
                innings_number=curr_inn_num,
                cycle=existing_match.get("current_cycle", 1),
                cycle_innings=1,
                batting_team=TEAM_A_NAME,
                bowling_team=TEAM_B_NAME,
                striker=batters[0],
                non_striker=batters[1],
                current_bowler=bowlers[0],
            )
            await db[INNINGS_COLLECTION].insert_one(innings_doc)

    return {"status": "seeded", "match_id": "demo", "admin_email": admin_email}

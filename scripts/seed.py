#!/usr/bin/env python3
"""Standalone MongoDB seed script for Krikbuzz Live (demo match, players, admin account)."""

import asyncio
import os
import sys

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "backend"))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

os.chdir(BACKEND_DIR)

from app.database import mongo_manager
from app.services.seed_service import seed_database


async def main() -> None:
    await mongo_manager.connect()
    try:
        result = await seed_database()
        print(f"Seed complete: {result}")
    finally:
        await mongo_manager.close()


if __name__ == "__main__":
    asyncio.run(main())

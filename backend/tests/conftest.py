import os
import pytest
import pytest_asyncio

# Use an isolated local MongoDB test database and disable background simulator loop during tests
os.environ["MONGODB_URL"] = "mongodb://localhost:27017"
os.environ["MONGODB_DB_NAME"] = "krikbuzz_live_test"
os.environ["SIMULATOR_ENABLED"] = "false"
os.environ["GEMINI_API_KEY"] = ""

from app.config import get_settings
get_settings.cache_clear()

from app.database import mongo_manager
from app.services.seed_service import seed_database
from app.utils.redis_client import redis_manager


@pytest_asyncio.fixture(scope="function")
async def clean_db():
    await mongo_manager.connect(db_name="krikbuzz_live_test")
    assert mongo_manager.client is not None
    await mongo_manager.client.drop_database("krikbuzz_live_test")
    await mongo_manager.ensure_indexes()
    await seed_database()
    await redis_manager.connect()
    yield mongo_manager.db
    await redis_manager.close()
    await mongo_manager.close()

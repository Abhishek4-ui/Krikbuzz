import asyncio
import logging
from typing import Any, Awaitable, Callable, Optional, TypeVar
from pymongo import AsyncMongoClient, ASCENDING, DESCENDING
from pymongo.asynchronous.database import AsyncDatabase
from pymongo.asynchronous.client_session import AsyncClientSession
from pymongo.errors import PyMongoError

from app.config import get_settings

logger = logging.getLogger(__name__)

T = TypeVar("T")


class MongoManager:
    def __init__(self) -> None:
        self.client: Optional[AsyncMongoClient] = None
        self.db: Optional[AsyncDatabase] = None
        self.supports_transactions: bool = False

    async def connect(self, url: Optional[str] = None, db_name: Optional[str] = None) -> None:
        settings = get_settings()
        mongo_url = url or settings.MONGODB_URL
        database_name = db_name or settings.MONGODB_DB_NAME
        self.client = AsyncMongoClient(
            mongo_url,
            serverSelectionTimeoutMS=5000,
            connectTimeoutMS=5000,
        )
        self.db = self.client[database_name]
        # Verify connectivity & detect replica set / transaction support
        try:
            hello = await self.db.command("hello")
            self.supports_transactions = bool(
                hello.get("setName") or hello.get("msg") == "isdbgrid"
            )
            logger.info(
                "Connected to MongoDB database '%s' (transactions=%s)",
                database_name,
                self.supports_transactions,
            )
        except Exception as exc:
            logger.error("MongoDB connection check failed: %s", exc)
            raise

        await self.ensure_indexes()

    async def close(self) -> None:
        if self.client is not None:
            await self.client.close()
            self.client = None
            self.db = None

    async def ping(self) -> bool:
        if self.db is None:
            return False
        try:
            res = await self.db.command("ping")
            return bool(res.get("ok"))
        except Exception:
            return False

    async def ensure_indexes(self) -> None:
        assert self.db is not None
        # Users
        await self.db["users"].create_index([("email", ASCENDING)], unique=True, name="uniq_user_email")

        # Matches (_id is match_id string, e.g. 'demo')
        await self.db["matches"].create_index([("status", ASCENDING)], name="idx_match_status")

        # Innings
        await self.db["innings"].create_index(
            [("match_id", ASCENDING), ("innings_number", ASCENDING)],
            unique=True,
            name="uniq_match_innings",
        )

        # Players
        await self.db["players"].create_index([("team", ASCENDING)], name="idx_player_team")
        await self.db["players"].create_index(
            [("name", ASCENDING), ("team", ASCENDING)],
            unique=True,
            name="uniq_player_name_team",
        )

        # Balls
        await self.db["balls"].create_index(
            [("match_id", ASCENDING), ("seq", ASCENDING)],
            unique=True,
            name="uniq_match_seq",
        )
        await self.db["balls"].create_index(
            [("match_id", ASCENDING), ("innings", ASCENDING), ("over", ASCENDING)],
            name="idx_ball_match_innings_over",
        )

        # Predictions
        await self.db["predictions"].create_index(
            [
                ("user_id", ASCENDING),
                ("match_id", ASCENDING),
                ("innings", ASCENDING),
                ("over", ASCENDING),
            ],
            unique=True,
            name="uniq_user_match_innings_over_prediction",
        )
        await self.db["predictions"].create_index(
            [("match_id", ASCENDING), ("innings", ASCENDING), ("over", ASCENDING), ("status", ASCENDING)],
            name="idx_pred_settlement",
        )
        await self.db["predictions"].create_index(
            [("match_id", ASCENDING), ("user_id", ASCENDING)],
            name="idx_pred_leaderboard",
        )

        # Chat messages
        await self.db["chat_messages"].create_index(
            [("match_id", ASCENDING), ("created_at", DESCENDING)],
            name="idx_chat_match_time",
        )
        await self.db["chat_messages"].create_index(
            [("moderation_status", ASCENDING)],
            name="idx_chat_moderation",
        )

        # Innings summaries
        await self.db["innings_summaries"].create_index(
            [("match_id", ASCENDING), ("innings", ASCENDING)],
            unique=True,
            name="uniq_summary_match_innings",
        )

    async def run_transaction(
        self,
        fn: Callable[[Optional[AsyncClientSession]], Awaitable[T]],
        max_retries: int = 5,
    ) -> T:
        """
        Execute `fn(session)` inside a MongoDB transaction when running on a replica set
        or Atlas cluster, with automatic retry on TransientTransactionError / WriteConflict.
        On a standalone local MongoDB, executes atomically with session=None.
        """
        if self.client is not None and self.supports_transactions:
            for attempt in range(max_retries):
                try:
                    async with self.client.start_session() as session:
                        async with await session.start_transaction():
                            return await fn(session)
                except PyMongoError as exc:
                    if (
                        exc.has_error_label("TransientTransactionError")
                        or exc.has_error_label("UnknownTransactionCommitResult")
                        or getattr(exc, "code", None) == 112
                    ) and attempt < max_retries - 1:
                        await asyncio.sleep(0.05 * (attempt + 1))
                        continue
                    raise
        return await fn(None)


mongo_manager = MongoManager()


def get_db() -> AsyncDatabase:
    if mongo_manager.db is None:
        raise RuntimeError("MongoDB is not connected")
    return mongo_manager.db

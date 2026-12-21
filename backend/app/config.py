from functools import lru_cache
from typing import List
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    MONGODB_URL: str = "mongodb://localhost:27017"
    MONGODB_DB_NAME: str = "krikbuzz_live"

    REDIS_URL: str = "redis://localhost:6379/0"

    JWT_SECRET: str = "krikbuzz_live_dev_secret_please_change_in_production_32chars"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60

    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-2.0-flash"

    ADMIN_EMAIL: str = "admin@krikbuzz.live"
    ADMIN_PASSWORD: str = "AdminPassword123!"

    SIMULATOR_INTERVAL_SECONDS: float = 2.0
    SIMULATOR_ENABLED: bool = True
    MATCH_OVERS: int = 20

    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    @field_validator("MONGODB_URL")
    @classmethod
    def validate_mongo_url(cls, v: str) -> str:
        if not v or not v.strip():
            raise ValueError("MONGODB_URL must be configured")
        return v.strip()

    @field_validator("JWT_SECRET")
    @classmethod
    def validate_jwt_secret(cls, v: str) -> str:
        if not v or len(v.strip()) < 16:
            raise ValueError("JWT_SECRET must be at least 16 characters")
        return v.strip()

    @property
    def cors_origins_list(self) -> List[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]

    @property
    def ai_enabled(self) -> bool:
        return bool(self.GEMINI_API_KEY and self.GEMINI_API_KEY.strip())


@lru_cache
def get_settings() -> Settings:
    return Settings()

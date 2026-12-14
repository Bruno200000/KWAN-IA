from functools import lru_cache
import os
from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    APP_NAME: str = "KWAN IA API"
    APP_VERSION: str = "1.1.0"

    # Base de données : NEON_DATABASE_URL prioritaire (Neon Serverless PostgreSQL + pgvector),
    # sinon DATABASE_URL, sinon SQLite local pour démarrage sans configuration.
    NEON_DATABASE_URL: str = ""
    POSTGRES_URL: str = ""
    DATABASE_URL: str = ""

    # Stockage : "local" ou "supabase"
    STORAGE_PROVIDER: str = "local"
    LOCAL_STORAGE_DIR: str = "/tmp/kwan-storage" if os.environ.get("VERCEL") else "./storage"
    SUPABASE_URL: str = ""
    SUPABASE_SERVICE_ROLE_KEY: str = ""
    SUPABASE_STORAGE_BUCKET: str = "kwan-audio"

    @property
    def effective_local_storage_dir(self) -> str:
        storage_path = Path(self.LOCAL_STORAGE_DIR).expanduser().resolve()
        vercel_task_dir = Path("/var/task").resolve()
        if storage_path == vercel_task_dir or vercel_task_dir in storage_path.parents:
            return "/tmp/kwan-storage"
        return str(storage_path)

    # Authentification JWT
    JWT_SECRET_KEY: str = "kwan-ai-dev-secret-change-in-production"
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_MINUTES: int = 1440

    # Services vocaux modulaires (interfaces indépendantes)
    ASR_PROVIDER: str = "honest_stub"
    ASR_ENDPOINT_URL: str = ""
    TTS_PROVIDER: str = "corpus_native"
    TTS_ENDPOINT_URL: str = ""

    # Intelligence artificielle (RAG + LLM)
    LLM_PROVIDER: str = "grounded_local"
    LLM_API_KEY: str = ""
    LLM_BASE_URL: str = "https://api.openai.com/v1"
    LLM_MODEL: str = "gpt-4o-mini"

    CORS_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:3000"

    @property
    def effective_database_url(self) -> str:
        default_sqlite = (
            "sqlite:////tmp/kwan_ai.db"
            if os.environ.get("VERCEL")
            else "sqlite:///./kwan_ai.db"
        )
        raw = (
            self.NEON_DATABASE_URL
            or self.DATABASE_URL
            or self.POSTGRES_URL
            or default_sqlite
        ).strip()
        if raw.startswith("postgres://"):
            raw = "postgresql+psycopg://" + raw[len("postgres://") :]
        elif raw.startswith("postgresql://") and "+psycopg" not in raw:
            raw = "postgresql+psycopg://" + raw[len("postgresql://") :]
        return raw

    @property
    def cors_origins_list(self) -> List[str]:
        origins = [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]
        vercel_url = os.environ.get("VERCEL_URL", "").strip()
        if vercel_url:
            origins.append(f"https://{vercel_url}")
        return origins

    @property
    def is_postgres(self) -> bool:
        return self.effective_database_url.startswith("postgresql")

    @property
    def is_neon(self) -> bool:
        return "neon.tech" in self.effective_database_url or bool(self.NEON_DATABASE_URL)


@lru_cache
def get_settings() -> Settings:
    return Settings()

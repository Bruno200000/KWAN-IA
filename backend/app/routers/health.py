from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db

router = APIRouter(prefix="/api", tags=["Santé"])


@router.get("/health")
def health_check(db: Session = Depends(get_db)):
    settings = get_settings()
    db.execute(text("SELECT 1"))
    pgvector_active = False
    if settings.is_postgres:
        try:
            row = db.execute(
                text("SELECT 1 FROM pg_extension WHERE extname = 'vector'")
            ).first()
            pgvector_active = row is not None
        except Exception:
            pgvector_active = False

    db_provider = (
        "neon_postgres"
        if settings.is_neon
        else ("postgres" if settings.is_postgres else "sqlite_local")
    )
    return {
        "status": "ok",
        "service": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "database_dialect": "postgresql" if settings.is_postgres else "sqlite",
        "database_provider": db_provider,
        "pgvector_enabled": pgvector_active,
        "asr_provider": settings.ASR_PROVIDER,
        "tts_provider": settings.TTS_PROVIDER,
        "llm_provider": settings.LLM_PROVIDER,
    }

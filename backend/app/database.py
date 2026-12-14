from sqlalchemy import create_engine, event, text
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.config import get_settings

settings = get_settings()
db_url = settings.effective_database_url

engine_kwargs: dict = {"pool_pre_ping": True}
if db_url.startswith("sqlite"):
    engine_kwargs["connect_args"] = {"check_same_thread": False}
else:
    # Paramètres optimisés pour Neon Serverless PostgreSQL (reprise après veille + keepalives)
    engine_kwargs["pool_recycle"] = 240
    engine_kwargs["pool_size"] = 5
    engine_kwargs["max_overflow"] = 10
    engine_kwargs["connect_args"] = {
        "connect_timeout": 15,
        "keepalives": 1,
        "keepalives_idle": 30,
        "keepalives_interval": 10,
        "keepalives_count": 5,
    }

engine = create_engine(db_url, **engine_kwargs)

if db_url.startswith("sqlite"):
    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON;")
        cursor.close()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    pass


def ensure_pgvector_ready() -> bool:
    """Active l'extension pgvector et les colonnes vector(256) sur Neon / PostgreSQL."""
    if not settings.is_postgres:
        return False
    try:
        with engine.begin() as conn:
            conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector;"))
            conn.execute(
                text(
                    "ALTER TABLE IF EXISTS vocabulary_entries "
                    "ADD COLUMN IF NOT EXISTS embedding vector(256);"
                )
            )
            conn.execute(
                text(
                    "ALTER TABLE IF EXISTS grammar_rules "
                    "ADD COLUMN IF NOT EXISTS embedding vector(256);"
                )
            )
        return True
    except Exception:
        return False


def get_db():
    db = SessionLocal()
    try:
        # Vérification rapide si la connexion Neon sort de veille
        if settings.is_postgres:
            try:
                db.execute(text("SELECT 1"))
            except OperationalError:
                db.close()
                engine.dispose()
                db = SessionLocal()
                db.execute(text("SELECT 1"))
        yield db
    finally:
        db.close()

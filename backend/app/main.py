from contextlib import asynccontextmanager
import mimetypes

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from sqlalchemy import text
from sqlalchemy.exc import OperationalError

from app.config import get_settings
from app.database import Base, SessionLocal, engine, ensure_pgvector_ready
from app.routers import admin, auth, chat, health, languages, learning, voice
from app.seed import deactivate_demo_accounts, ensure_bootstrap_admin, seed_database
from app.services.storage import get_storage_service

settings = get_settings()


@asynccontextmanager
async def lifespan(_: FastAPI):
    already_seeded = False
    if settings.is_postgres:
        try:
            with engine.connect() as conn:
                res = conn.execute(text("SELECT COUNT(*) FROM languages")).scalar()
                already_seeded = bool(res and res > 0)
        except Exception:
            already_seeded = False

    if not already_seeded:
        Base.metadata.create_all(bind=engine)
        if settings.is_postgres:
            ensure_pgvector_ready()
    db = SessionLocal()
    try:
        if not already_seeded:
            seed_database(db)
        deactivate_demo_accounts(db)
        ensure_bootstrap_admin(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description="API de KWAN IA : Intelligence artificielle dédiée aux langues et cultures africaines (Neon PostgreSQL + pgvector).",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health.router)
app.include_router(auth.router)
app.include_router(languages.router)
app.include_router(voice.router)
app.include_router(chat.router)
app.include_router(learning.router)
app.include_router(admin.router)


@app.exception_handler(OperationalError)
async def db_operational_error_handler(_: Request, exc: OperationalError):
    engine.dispose()
    return JSONResponse(
        status_code=503,
        content={
            "detail": f"Erreur de connexion Neon ({type(exc).__name__}): {exc}"
        },
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(_: Request, exc: Exception):
    return JSONResponse(
        status_code=500,
        content={
            "detail": f"Backend {type(exc).__name__}: {exc}"
        },
    )


@app.get("/api/storage/{file_path:path}")
def serve_storage_file(file_path: str):
    storage = get_storage_service()
    try:
        data = storage.read_bytes(file_path)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="Fichier audio introuvable.")
    mime, _ = mimetypes.guess_type(file_path)
    return Response(content=data, media_type=mime or "application/octet-stream")

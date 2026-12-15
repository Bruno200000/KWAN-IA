import io
import os
import tempfile
import wave
from pathlib import Path

import pytest
from fastapi.testclient import TestClient


@pytest.fixture(scope="module")
def client():
    tmp_dir = tempfile.mkdtemp(prefix="kwan_test_")
    db_path = Path(tmp_dir) / "test.db"
    os.environ["NEON_DATABASE_URL"] = ""
    os.environ["DATABASE_URL"] = f"sqlite:///{db_path.as_posix()}"
    os.environ["LOCAL_STORAGE_DIR"] = str(Path(tmp_dir) / "storage")

    from app.config import get_settings
    get_settings.cache_clear()

    from app.main import app
    with TestClient(app) as c:
        yield c


def _dummy_wav() -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(16000)
        wf.writeframes(b"\x00\x01" * 1600)
    return buf.getvalue()


def test_local_storage_does_not_create_directory_until_writing(tmp_path: Path):
    from app.services.storage import LocalStorageService

    storage_dir = tmp_path / "not-created"
    storage = LocalStorageService(str(storage_dir))

    assert storage.get_public_url("audio/sample.wav") == "/api/storage/audio/sample.wav"
    assert not storage_dir.exists()

    storage.save_bytes("audio", "sample.wav", b"audio", "audio/wav")
    assert storage_dir.is_dir()


def test_settings_uses_writable_storage_for_vercel_task_path():
    from app.config import Settings

    settings = Settings(LOCAL_STORAGE_DIR="/var/task/storage")

    assert settings.effective_local_storage_dir == "/tmp/kwan-storage"


def test_health_and_seeded_languages(client: TestClient):
    res = client.get("/api/health")
    assert res.status_code == 200
    health_data = res.json()
    assert health_data["status"] == "ok"
    assert "database_provider" in health_data
    assert "pgvector_enabled" in health_data

    # Test Neon URL normalization
    from app.config import Settings
    s = Settings(NEON_DATABASE_URL="postgres://user:pass@ep-demo.aws.neon.tech/neondb?sslmode=require")
    assert s.effective_database_url.startswith("postgresql+psycopg://")
    assert s.is_neon is True

    langs_res = client.get("/api/languages")
    assert langs_res.status_code == 200
    langs = langs_res.json()
    slugs = [l["slug"] for l in langs]
    assert slugs[:5] == ["tagbana", "djimini", "djamala", "mangoro", "dioula"]
    tagbana = langs[0]
    assert tagbana["badge_text"] == "PREMIÈRE LANGUE DISPONIBLE"
    assert len(tagbana["varieties"]) >= 5


@pytest.mark.parametrize("role", ["learner", "contributor"])
def test_registration_persists_user_and_allows_login(client: TestClient, role: str):
    email = f"nouveau.{role}@example.com"
    password = "un-mot-de-passe-solide"
    registration = client.post(
        "/api/auth/register",
        json={
            "email": email,
            "full_name": "Nouvel Utilisateur",
            "password": password,
            "role": role,
        },
    )
    assert registration.status_code == 200
    registered_user = registration.json()["user"]
    assert registered_user["role"] == role

    login = client.post(
        "/api/auth/login",
        json={
            "email": email.upper(),
            "password": password,
        },
    )
    assert login.status_code == 200
    assert login.json()["user"] == registered_user

    me = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {login.json()['access_token']}"},
    )
    assert me.status_code == 200
    assert me.json()["authenticated"] is True
    assert me.json()["user"] == registered_user


def test_rag_verified_and_unverified_honesty(client: TestClient):
    # Verified Tagbana greeting
    res_ok = client.post(
        "/api/chat",
        json={"message": "Comment dit-on bonjour le matin en Tagbana ?", "language_slug": "tagbana", "variety_slug": "katiola"},
    )
    assert res_ok.status_code == 200
    data_ok = res_ok.json()
    assert data_ok["verified_translation_found"] is True
    assert "Fo gnin nän" in data_ok["reply"]

    # Verified Tagbana greeting conversation
    res_tag = client.post(
        "/api/chat",
        json={"message": "Fo gnin nän", "language_slug": "tagbana", "variety_slug": "katiola"},
    )
    assert res_tag.status_code == 200
    assert "Mbah a yéléman yah" in res_tag.json()["reply"]

    # Verified Dioula greeting conversation
    res_dioula = client.post(
        "/api/chat",
        json={"message": "I ni sogoma", "language_slug": "dioula"},
    )
    assert res_dioula.status_code == 200
    assert "Nba !" in res_dioula.json()["reply"]

    # Verified Mangoro corpus query
    res_mangoro = client.post(
        "/api/chat",
        json={"message": "Que veut dire Woyahou ?", "language_slug": "mangoro"},
    )
    assert res_mangoro.status_code == 200
    assert res_mangoro.json()["verified_translation_found"] is True

    # Platform knowledge base query
    res_kb = client.post(
        "/api/chat",
        json={"message": "Qu'est-ce que KWAN ?", "language_slug": "tagbana"},
    )
    assert res_kb.status_code == 200
    assert "intelligence de nos langues" in res_kb.json()["reply"].lower()

    # Unverified / unknown translation request must NEVER invent a translation
    res_unknown = client.post(
        "/api/chat",
        json={"message": "Comment dit-on ordinateur quantique supraconducteur ?", "language_slug": "tagbana"},
    )
    assert res_unknown.status_code == 200
    data_unknown = res_unknown.json()
    assert data_unknown["verified_translation_found"] is False
    assert data_unknown["unverified_warning"] is not None
    assert "n'invente jamais" in data_unknown["reply"].lower() or "pas encore" in data_unknown["reply"].lower()


def test_platform_questions_use_published_knowledge(client: TestClient):
    languages = client.post(
        "/api/chat",
        json={
            "message": "Quelles langues puis-je apprendre sur cette plateforme ?",
            "language_slug": "tagbana",
        },
    )
    assert languages.status_code == 200
    assert "7 langues publiées" in languages.json()["reply"]
    assert "Tagbana" in languages.json()["reply"]
    assert "Baoulé" in languages.json()["reply"]

    baoule = client.post(
        "/api/chat",
        json={"message": "Le Baoulé est-il disponible ici ?", "language_slug": "tagbana"},
    )
    assert baoule.status_code == 200
    assert "Oui, le Baoulé est disponible" in baoule.json()["reply"]

    mission = client.post(
        "/api/chat",
        json={"message": "Pourquoi cette plateforme existe ?", "language_slug": "tagbana"},
    )
    assert mission.status_code == 200
    assert "préserver" in mission.json()["reply"].lower()

    translation = client.post(
        "/api/chat",
        json={
            "message": "Comment dit-on apprendre en Tagbana ?",
            "language_slug": "tagbana",
        },
    )
    assert translation.status_code == 200
    assert "langues publiées" not in translation.json()["reply"]


def test_voice_converse_honest_asr_and_storage(client: TestClient):
    wav = _dummy_wav()
    res = client.post(
        "/api/voice/converse",
        files={"file": ("sample.wav", wav, "audio/wav")},
        data={"language_slug": "tagbana", "variety_slug": "katiola"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["asr_supported_for_language"] is False
    assert body["asr_status"] == "model_unavailable_for_language"
    assert body["uploaded_audio_url"].startswith("/api/storage/")

    # Ensure stored audio file is actually downloadable
    audio_res = client.get(body["uploaded_audio_url"])
    assert audio_res.status_code == 200
    assert len(audio_res.content) == len(wav)

    voice_question = client.post(
        "/api/voice/converse",
        files={"file": ("sample.wav", wav, "audio/wav")},
        data={
            "language_slug": "tagbana",
            "fallback_text": "Quelles langues sont disponibles sur la plateforme ?",
        },
    )
    assert voice_question.status_code == 200
    assert "7 langues publiées" in voice_question.json()["kwan_reply"]


def test_learning_lessons_quiz_and_progress(client: TestClient):
    lessons = client.get("/api/learning/tagbana/lessons").json()
    assert len(lessons) == 3
    assert [l["level"] for l in lessons] == [1, 2, 3]

    quizzes = client.get("/api/learning/tagbana/quizzes").json()
    assert len(quizzes) >= 1
    q = quizzes[0]
    sub = client.post(
        f"/api/learning/quizzes/{q['id']}/submit",
        json={"client_session_id": "test-sess-1", "answers": [0, 1, 0]},
    )
    assert sub.status_code == 200
    assert sub.json()["score"] == 3

    prog = client.get("/api/learning/tagbana/progress?client_session_id=test-sess-1").json()
    assert prog["learned_words_count"] >= 1


def test_admin_dynamic_language_and_workflow(client: TestClient):
    login = client.post(
        "/api/auth/login",
        json={"email": "admin@kwan.ai", "password": "kwan-admin-2026"},
    )
    assert login.status_code == 200
    token = login.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Create a new language dynamically without code changes (e.g. Agni in BROUILLON)
    new_lang = client.post(
        "/api/admin/languages",
        headers=headers,
        json={
            "slug": "agni",
            "name": "Agni",
            "linguistic_family": "Niger-Congo · Kwa",
            "primary_region": "Est de la Côte d'Ivoire (Abengourou, Bondoukou)",
            "description": "Langue akan parlée à l'est de la Côte d'Ivoire.",
            "workflow_status": "BROUILLON",
        },
    )
    assert new_lang.status_code == 200
    lang_id = new_lang.json()["id"]

    # Not yet in public list while BROUILLON
    public_slugs = [l["slug"] for l in client.get("/api/languages").json()]
    assert "agni" not in public_slugs

    # Workflow: BROUILLON -> EN_ATTENTE_DE_VALIDATION -> VALIDE -> PUBLIE
    for target in ["EN_ATTENTE_DE_VALIDATION", "VALIDE", "PUBLIE"]:
        tr = client.patch(
            f"/api/admin/workflow/language/{lang_id}",
            headers=headers,
            json={"target_status": target},
        )
        assert tr.status_code == 200
        assert tr.json()["workflow_status"] == target

    # Now visible dynamically in public API!
    public_slugs_after = [l["slug"] for l in client.get("/api/languages").json()]
    assert "agni" in public_slugs_after

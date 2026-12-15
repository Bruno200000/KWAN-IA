from typing import Optional
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import (
    ALLOWED_WORKFLOW_TRANSITIONS,
    AudioRecording,
    Contributor,
    ConversationLog,
    DialectVariety,
    DocumentarySource,
    GrammarRule,
    Language,
    Lesson,
    LessonItem,
    Quiz,
    QuizQuestion,
    User,
    VocabularyEntry,
    WorkflowStatus,
)
from app.routers.auth import require_admin, require_administrator
from app.schemas import (
    ContributorCreateIn,
    DocumentarySourceCreateIn,
    GrammarRuleCreateIn,
    LanguageCreateIn,
    LessonCreateIn,
    QuizCreateIn,
    VarietyCreateIn,
    VocabularyCreateIn,
    WorkflowTransitionIn,
)
from app.services.rag import compute_text_embedding
from app.services.storage import get_storage_service

router = APIRouter(prefix="/api/admin", tags=["Espace Administrateur"])


def _validate_transition(current: str, target: str):
    if target not in {s.value for s in WorkflowStatus}:
        raise HTTPException(status_code=400, detail=f"Statut workflow invalide : {target}")
    allowed = ALLOWED_WORKFLOW_TRANSITIONS.get(current, set())
    if target not in allowed and current != target:
        raise HTTPException(
            status_code=400,
            detail=f"Transition non autorisée de {current} vers {target}.",
        )


@router.get("/stats")
def get_admin_stats(
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    pending_vocab = (
        db.query(VocabularyEntry)
        .filter(VocabularyEntry.workflow_status == WorkflowStatus.EN_ATTENTE_DE_VALIDATION.value)
        .count()
    )
    pending_audio = (
        db.query(AudioRecording)
        .filter(AudioRecording.workflow_status == WorkflowStatus.EN_ATTENTE_DE_VALIDATION.value)
        .count()
    )
    return {
        "languages_count": db.query(Language).count(),
        "varieties_count": db.query(DialectVariety).count(),
        "vocabulary_count": db.query(VocabularyEntry).count(),
        "grammar_rules_count": db.query(GrammarRule).count(),
        "audio_recordings_count": db.query(AudioRecording).count(),
        "lessons_count": db.query(Lesson).count(),
        "quizzes_count": db.query(Quiz).count(),
        "users_count": db.query(User).count(),
        "contributors_count": db.query(Contributor).count(),
        "sources_count": db.query(DocumentarySource).count(),
        "conversations_count": db.query(ConversationLog).count(),
        "pending_validations": pending_vocab + pending_audio,
    }


@router.get("/overview")
def get_admin_overview(
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    storage = get_storage_service()
    languages = db.query(Language).order_by(Language.created_at.asc()).all()
    varieties = db.query(DialectVariety).order_by(DialectVariety.created_at.asc()).all()
    vocab = (
        db.query(VocabularyEntry)
        .options(joinedload(VocabularyEntry.language), joinedload(VocabularyEntry.variety))
        .order_by(VocabularyEntry.created_at.desc())
        .all()
    )
    grammar_rules = db.query(GrammarRule).order_by(GrammarRule.created_at.desc()).all()
    recordings = db.query(AudioRecording).order_by(AudioRecording.created_at.desc()).all()
    lessons = db.query(Lesson).order_by(Lesson.level.asc(), Lesson.order_index.asc()).all()
    quizzes = db.query(Quiz).options(joinedload(Quiz.questions)).all()
    users = db.query(User).order_by(User.created_at.desc()).all()
    contributors = db.query(Contributor).order_by(Contributor.created_at.desc()).all()
    sources = db.query(DocumentarySource).order_by(DocumentarySource.created_at.desc()).all()
    recent_logs = (
        db.query(ConversationLog).order_by(ConversationLog.created_at.desc()).limit(25).all()
    )

    return {
        "languages": [
            {
                "id": l.id,
                "slug": l.slug,
                "name": l.name,
                "endonym": l.endonym,
                "iso_code": l.iso_code,
                "linguistic_family": l.linguistic_family,
                "primary_region": l.primary_region,
                "description": l.description,
                "is_featured": l.is_featured,
                "badge_text": l.badge_text,
                "workflow_status": l.workflow_status,
                "asr_available": l.asr_available,
                "tts_available": l.tts_available,
            }
            for l in languages
        ],
        "varieties": [
            {
                "id": v.id,
                "language_id": v.language_id,
                "slug": v.slug,
                "name": v.name,
                "locality": v.locality,
                "description": v.description,
                "workflow_status": v.workflow_status,
            }
            for v in varieties
        ],
        "vocabulary": [
            {
                "id": v.id,
                "language_id": v.language_id,
                "language_name": v.language.name if v.language else "",
                "variety_id": v.variety_id,
                "variety_name": v.variety.name if v.variety else None,
                "category": v.category,
                "term_native": v.term_native,
                "phonetic_ipa": v.phonetic_ipa,
                "translation_fr": v.translation_fr,
                "usage_context": v.usage_context,
                "workflow_status": v.workflow_status,
            }
            for v in vocab
        ],
        "grammar_rules": [
            {
                "id": g.id,
                "language_id": g.language_id,
                "title": g.title,
                "summary": g.summary,
                "workflow_status": g.workflow_status,
            }
            for g in grammar_rules
        ],
        "recordings": [
            {
                "id": r.id,
                "language_id": r.language_id,
                "vocabulary_id": r.vocabulary_id,
                "title": r.title,
                "audio_url": storage.get_public_url(r.storage_path),
                "recording_type": r.recording_type,
                "workflow_status": r.workflow_status,
            }
            for r in recordings
        ],
        "lessons": [
            {
                "id": l.id,
                "language_id": l.language_id,
                "level": l.level,
                "title": l.title,
                "description": l.description,
                "workflow_status": l.workflow_status,
            }
            for l in lessons
        ],
        "quizzes": [
            {
                "id": q.id,
                "language_id": q.language_id,
                "title": q.title,
                "level": q.level,
                "questions_count": len(q.questions),
                "workflow_status": q.workflow_status,
            }
            for q in quizzes
        ],
        "users": [
            {
                "id": u.id,
                "email": u.email,
                "full_name": u.full_name,
                "role": u.role,
                "preferred_language_slug": u.preferred_language_slug,
                "is_active": u.is_active,
            }
            for u in users
        ],
        "contributors": [
            {
                "id": c.id,
                "full_name": c.full_name,
                "language_id": c.language_id,
                "origin_locality": c.origin_locality,
                "role_title": c.role_title,
                "is_verified": c.is_verified,
            }
            for c in contributors
        ],
        "sources": [
            {
                "id": s.id,
                "language_id": s.language_id,
                "title": s.title,
                "authors": s.authors,
                "publication_year": s.publication_year,
                "source_type": s.source_type,
                "workflow_status": s.workflow_status,
            }
            for s in sources
        ],
        "recent_logs": [
            {
                "id": lg.id,
                "language_slug": lg.language_slug,
                "interaction_mode": lg.interaction_mode,
                "user_message": lg.user_message,
                "created_at": lg.created_at.isoformat(),
            }
            for lg in recent_logs
        ],
    }


@router.patch("/users/{user_id}/activate")
def activate_contributor_account(
    user_id: str,
    _: User = Depends(require_administrator),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Compte introuvable.")
    if user.role != "contributor":
        raise HTTPException(
            status_code=400,
            detail="Seuls les comptes contributeur peuvent être activés ici.",
        )

    contributor = db.query(Contributor).filter(Contributor.user_id == user.id).first()
    if contributor:
        contributor.is_verified = True
    else:
        db.add(
            Contributor(
                user_id=user.id,
                full_name=user.full_name,
                is_verified=True,
            )
        )
    user.is_active = True
    db.commit()
    return {"id": user.id, "role": user.role, "is_active": user.is_active}


@router.post("/languages")
def create_language(
    payload: LanguageCreateIn,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    slug = payload.slug.lower().strip().replace(" ", "-")
    if db.query(Language).filter(Language.slug == slug).first():
        raise HTTPException(status_code=400, detail="Une langue avec ce slug existe déjà.")
    lang = Language(
        slug=slug,
        name=payload.name.strip(),
        endonym=payload.endonym,
        iso_code=payload.iso_code,
        linguistic_family=payload.linguistic_family,
        primary_region=payload.primary_region,
        description=payload.description,
        cultural_notes=payload.cultural_notes,
        is_featured=payload.is_featured,
        badge_text=payload.badge_text,
        workflow_status=payload.workflow_status,
        asr_available=payload.asr_available,
        tts_available=payload.tts_available,
    )
    db.add(lang)
    db.commit()
    db.refresh(lang)
    return {"id": lang.id, "slug": lang.slug, "name": lang.name, "workflow_status": lang.workflow_status}


@router.post("/varieties")
def create_variety(
    payload: VarietyCreateIn,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    var = DialectVariety(
        language_id=payload.language_id,
        slug=payload.slug.lower().strip().replace(" ", "-"),
        name=payload.name.strip(),
        locality=payload.locality.strip(),
        description=payload.description,
        workflow_status=payload.workflow_status,
    )
    db.add(var)
    db.commit()
    db.refresh(var)
    return {"id": var.id, "name": var.name, "workflow_status": var.workflow_status}


@router.post("/vocabulary")
def create_vocabulary(
    payload: VocabularyCreateIn,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    doc_text = " ".join(
        filter(
            None,
            [
                payload.term_native,
                payload.translation_fr,
                payload.literal_meaning_fr,
                payload.usage_context,
                payload.cultural_note,
            ],
        )
    )
    entry = VocabularyEntry(
        language_id=payload.language_id,
        variety_id=payload.variety_id or None,
        category=payload.category,
        term_native=payload.term_native.strip(),
        phonetic_ipa=payload.phonetic_ipa,
        translation_fr=payload.translation_fr.strip(),
        literal_meaning_fr=payload.literal_meaning_fr,
        usage_context=payload.usage_context,
        cultural_note=payload.cultural_note,
        part_of_speech=payload.part_of_speech,
        source_id=payload.source_id or None,
        contributor_id=payload.contributor_id or None,
        workflow_status=payload.workflow_status,
        embedding_json=compute_text_embedding(doc_text),
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return {"id": entry.id, "term_native": entry.term_native, "workflow_status": entry.workflow_status}


@router.post("/grammar")
def create_grammar_rule(
    payload: GrammarRuleCreateIn,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    rule = GrammarRule(
        language_id=payload.language_id,
        variety_id=payload.variety_id or None,
        title=payload.title.strip(),
        summary=payload.summary.strip(),
        examples_json=payload.examples_json,
        source_id=payload.source_id or None,
        workflow_status=payload.workflow_status,
        embedding_json=compute_text_embedding(f"{payload.title} {payload.summary}"),
    )
    db.add(rule)
    db.commit()
    db.refresh(rule)
    return {"id": rule.id, "title": rule.title}


@router.post("/sources")
def create_source(
    payload: DocumentarySourceCreateIn,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    src = DocumentarySource(**payload.model_dump())
    db.add(src)
    db.commit()
    db.refresh(src)
    return {"id": src.id, "title": src.title}


@router.post("/contributors")
def create_contributor(
    payload: ContributorCreateIn,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    contrib = Contributor(**payload.model_dump())
    db.add(contrib)
    db.commit()
    db.refresh(contrib)
    return {"id": contrib.id, "full_name": contrib.full_name}


@router.post("/lessons")
def create_lesson(
    payload: LessonCreateIn,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    lesson = Lesson(
        language_id=payload.language_id,
        variety_id=payload.variety_id or None,
        level=payload.level,
        title=payload.title.strip(),
        description=payload.description.strip(),
        order_index=payload.order_index,
        estimated_minutes=payload.estimated_minutes,
        workflow_status=payload.workflow_status,
    )
    db.add(lesson)
    db.flush()
    for idx, vid in enumerate(payload.vocabulary_ids, start=1):
        db.add(LessonItem(lesson_id=lesson.id, vocabulary_id=vid, order_index=idx))
    db.commit()
    db.refresh(lesson)
    return {"id": lesson.id, "title": lesson.title, "workflow_status": lesson.workflow_status}


@router.post("/quizzes")
def create_quiz(
    payload: QuizCreateIn,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    quiz = Quiz(
        language_id=payload.language_id,
        lesson_id=payload.lesson_id or None,
        title=payload.title.strip(),
        level=payload.level,
        workflow_status=payload.workflow_status,
    )
    db.add(quiz)
    db.flush()
    for q in payload.questions:
        db.add(
            QuizQuestion(
                quiz_id=quiz.id,
                question_fr=q["question_fr"],
                options_json=q["options_json"],
                correct_option_index=q["correct_option_index"],
                explanation_fr=q.get("explanation_fr"),
                vocabulary_id=q.get("vocabulary_id"),
            )
        )
    db.commit()
    db.refresh(quiz)
    return {"id": quiz.id, "title": quiz.title}


@router.post("/audio")
async def upload_audio_recording(
    file: UploadFile = File(...),
    language_id: str = Form(...),
    title: str = Form(...),
    vocabulary_id: Optional[str] = Form(None),
    variety_id: Optional[str] = Form(None),
    recording_type: str = Form("native_speaker"),
    workflow_status: str = Form("EN_ATTENTE_DE_VALIDATION"),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    content = await file.read()
    storage = get_storage_service()
    path = storage.save_bytes(
        folder="audio/native",
        filename=file.filename or "native.webm",
        content=content,
        content_type=file.content_type or "audio/webm",
    )
    rec = AudioRecording(
        language_id=language_id,
        variety_id=variety_id or None,
        vocabulary_id=vocabulary_id or None,
        title=title.strip(),
        storage_path=path,
        mime_type=file.content_type or "audio/webm",
        recording_type=recording_type,
        workflow_status=workflow_status,
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    return {
        "id": rec.id,
        "title": rec.title,
        "audio_url": storage.get_public_url(rec.storage_path),
        "workflow_status": rec.workflow_status,
    }


@router.patch("/workflow/{entity_type}/{entity_id}")
def transition_workflow(
    entity_type: str,
    entity_id: str,
    payload: WorkflowTransitionIn,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    model_map = {
        "language": Language,
        "variety": DialectVariety,
        "vocabulary": VocabularyEntry,
        "grammar": GrammarRule,
        "audio": AudioRecording,
        "lesson": Lesson,
        "quiz": Quiz,
        "source": DocumentarySource,
    }
    model = model_map.get(entity_type)
    if not model:
        raise HTTPException(status_code=400, detail="Type d'entité inconnu.")

    obj = db.query(model).filter(model.id == entity_id).first()
    if not obj:
        raise HTTPException(status_code=404, detail="Élément introuvable.")

    _validate_transition(obj.workflow_status, payload.target_status)
    obj.workflow_status = payload.target_status
    if entity_type == "vocabulary" and payload.target_status in {
        WorkflowStatus.VALIDE.value,
        WorkflowStatus.PUBLIE.value,
    }:
        obj.validated_by_id = admin_user.id

    db.commit()
    return {"id": obj.id, "entity_type": entity_type, "workflow_status": obj.workflow_status}

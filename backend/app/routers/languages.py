from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import (
    AudioRecording,
    Contributor,
    DialectVariety,
    DocumentarySource,
    GrammarRule,
    Language,
    Lesson,
    VocabularyEntry,
    WorkflowStatus,
)
from app.schemas import (
    DialectVarietyOut,
    DocumentarySourceOut,
    GrammarRuleOut,
    LanguageDetailOut,
    LanguageSummaryOut,
    VocabularyEntryOut,
)
from app.services.storage import get_storage_service

router = APIRouter(prefix="/api/languages", tags=["Langues & Base de connaissances"])

PUBLIC_STATUSES = [WorkflowStatus.VALIDE.value, WorkflowStatus.PUBLIE.value]


def _serialize_vocab(entry: VocabularyEntry) -> VocabularyEntryOut:
    storage = get_storage_service()
    native_audio: Optional[AudioRecording] = next(
        (
            a
            for a in entry.audio_recordings
            if a.workflow_status in PUBLIC_STATUSES and a.recording_type == "native_speaker"
        ),
        None,
    )
    any_audio: Optional[AudioRecording] = native_audio or next(
        (a for a in entry.audio_recordings if a.workflow_status in PUBLIC_STATUSES), None
    )
    return VocabularyEntryOut(
        id=entry.id,
        language_id=entry.language_id,
        variety_id=entry.variety_id,
        variety_name=entry.variety.name if entry.variety else None,
        category=entry.category,
        term_native=entry.term_native,
        phonetic_ipa=entry.phonetic_ipa,
        translation_fr=entry.translation_fr,
        literal_meaning_fr=entry.literal_meaning_fr,
        usage_context=entry.usage_context,
        cultural_note=entry.cultural_note,
        part_of_speech=entry.part_of_speech,
        workflow_status=entry.workflow_status,
        source_title=entry.source.title if entry.source else None,
        audio_url=storage.get_public_url(any_audio.storage_path) if any_audio else None,
        has_native_audio=native_audio is not None,
    )


@router.get("", response_model=List[LanguageSummaryOut])
def list_languages(db: Session = Depends(get_db)):
    storage = get_storage_service()
    languages = (
        db.query(Language)
        .options(joinedload(Language.varieties))
        .filter(Language.workflow_status == WorkflowStatus.PUBLIE.value)
        .order_by(Language.is_featured.desc(), Language.created_at.asc())
        .all()
    )
    results: List[LanguageSummaryOut] = []
    for lang in languages:
        lessons_count = (
            db.query(Lesson)
            .filter(Lesson.language_id == lang.id, Lesson.workflow_status.in_(PUBLIC_STATUSES))
            .count()
        )
        vocab_count = (
            db.query(VocabularyEntry)
            .filter(
                VocabularyEntry.language_id == lang.id,
                VocabularyEntry.workflow_status.in_(PUBLIC_STATUSES),
            )
            .count()
        )
        sample_vocab = (
            db.query(VocabularyEntry)
            .filter(
                VocabularyEntry.language_id == lang.id,
                VocabularyEntry.workflow_status.in_(PUBLIC_STATUSES),
            )
            .order_by(VocabularyEntry.created_at.asc())
            .first()
        )
        sample_audio = (
            db.query(AudioRecording)
            .filter(
                AudioRecording.language_id == lang.id,
                AudioRecording.workflow_status.in_(PUBLIC_STATUSES),
            )
            .order_by(
                (AudioRecording.recording_type == "native_speaker").desc(),
                AudioRecording.created_at.desc(),
            )
            .first()
        )
        published_varieties = [
            DialectVarietyOut.model_validate(v)
            for v in lang.varieties
            if v.workflow_status in PUBLIC_STATUSES
        ]
        results.append(
            LanguageSummaryOut(
                id=lang.id,
                slug=lang.slug,
                name=lang.name,
                endonym=lang.endonym,
                iso_code=lang.iso_code,
                linguistic_family=lang.linguistic_family,
                primary_region=lang.primary_region,
                description=lang.description,
                cultural_notes=lang.cultural_notes,
                is_featured=lang.is_featured,
                badge_text=lang.badge_text,
                workflow_status=lang.workflow_status,
                asr_available=lang.asr_available,
                tts_available=lang.tts_available,
                lessons_count=lessons_count,
                vocabulary_count=vocab_count,
                varieties=published_varieties,
                sample_audio_url=storage.get_public_url(sample_audio.storage_path) if sample_audio else None,
                sample_phrase=sample_vocab.term_native if sample_vocab else None,
                sample_translation=sample_vocab.translation_fr if sample_vocab else None,
            )
        )
    return results


@router.get("/{slug}", response_model=LanguageDetailOut)
def get_language_detail(slug: str, db: Session = Depends(get_db)):
    storage = get_storage_service()
    lang = (
        db.query(Language)
        .options(
            joinedload(Language.varieties),
            joinedload(Language.grammar_rules),
            joinedload(Language.documentary_sources),
        )
        .filter(Language.slug == slug)
        .first()
    )
    if not lang:
        raise HTTPException(status_code=404, detail="Langue introuvable.")

    lessons_count = (
        db.query(Lesson)
        .filter(Lesson.language_id == lang.id, Lesson.workflow_status.in_(PUBLIC_STATUSES))
        .count()
    )
    vocab_count = (
        db.query(VocabularyEntry)
        .filter(
            VocabularyEntry.language_id == lang.id,
            VocabularyEntry.workflow_status.in_(PUBLIC_STATUSES),
        )
        .count()
    )
    contributors = db.query(Contributor).filter(Contributor.language_id == lang.id).all()
    sample_vocab = (
        db.query(VocabularyEntry)
        .filter(
            VocabularyEntry.language_id == lang.id,
            VocabularyEntry.workflow_status.in_(PUBLIC_STATUSES),
        )
        .first()
    )
    sample_audio = (
        db.query(AudioRecording)
        .filter(
            AudioRecording.language_id == lang.id,
            AudioRecording.workflow_status.in_(PUBLIC_STATUSES),
        )
        .first()
    )

    return LanguageDetailOut(
        id=lang.id,
        slug=lang.slug,
        name=lang.name,
        endonym=lang.endonym,
        iso_code=lang.iso_code,
        linguistic_family=lang.linguistic_family,
        primary_region=lang.primary_region,
        description=lang.description,
        cultural_notes=lang.cultural_notes,
        is_featured=lang.is_featured,
        badge_text=lang.badge_text,
        workflow_status=lang.workflow_status,
        asr_available=lang.asr_available,
        tts_available=lang.tts_available,
        lessons_count=lessons_count,
        vocabulary_count=vocab_count,
        varieties=[
            DialectVarietyOut.model_validate(v)
            for v in lang.varieties
            if v.workflow_status in PUBLIC_STATUSES
        ],
        sample_audio_url=storage.get_public_url(sample_audio.storage_path) if sample_audio else None,
        sample_phrase=sample_vocab.term_native if sample_vocab else None,
        sample_translation=sample_vocab.translation_fr if sample_vocab else None,
        grammar_rules=[
            GrammarRuleOut(
                id=g.id,
                language_id=g.language_id,
                variety_id=g.variety_id,
                title=g.title,
                summary=g.summary,
                examples_json=g.examples_json or [],
                workflow_status=g.workflow_status,
            )
            for g in lang.grammar_rules
            if g.workflow_status in PUBLIC_STATUSES
        ],
        documentary_sources=[
            DocumentarySourceOut.model_validate(s)
            for s in lang.documentary_sources
            if s.workflow_status in PUBLIC_STATUSES
        ],
        contributors=[
            {
                "id": c.id,
                "full_name": c.full_name,
                "origin_locality": c.origin_locality,
                "role_title": c.role_title,
                "is_verified": c.is_verified,
            }
            for c in contributors
        ],
    )


@router.get("/{slug}/vocabulary", response_model=List[VocabularyEntryOut])
def get_language_vocabulary(
    slug: str,
    variety_slug: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    lang = db.query(Language).filter(Language.slug == slug).first()
    if not lang:
        raise HTTPException(status_code=404, detail="Langue introuvable.")

    q = (
        db.query(VocabularyEntry)
        .options(
            joinedload(VocabularyEntry.variety),
            joinedload(VocabularyEntry.source),
            joinedload(VocabularyEntry.audio_recordings),
        )
        .filter(
            VocabularyEntry.language_id == lang.id,
            VocabularyEntry.workflow_status.in_(PUBLIC_STATUSES),
        )
    )
    if variety_slug:
        var = (
            db.query(DialectVariety)
            .filter(DialectVariety.language_id == lang.id, DialectVariety.slug == variety_slug)
            .first()
        )
        if var:
            q = q.filter(
                (VocabularyEntry.variety_id == var.id) | (VocabularyEntry.variety_id.is_(None))
            )
    if category:
        q = q.filter(VocabularyEntry.category == category)

    entries = q.order_by(VocabularyEntry.created_at.asc()).all()
    if search:
        s = search.lower().strip()
        entries = [
            e
            for e in entries
            if s in e.term_native.lower()
            or s in e.translation_fr.lower()
            or (e.usage_context and s in e.usage_context.lower())
        ]
    return [_serialize_vocab(e) for e in entries]

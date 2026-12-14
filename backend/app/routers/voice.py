from typing import Optional
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import (
    AudioRecording,
    ConversationLog,
    DialectVariety,
    Language,
    WorkflowStatus,
)
from app.schemas import VerifiedCitation, VoiceConverseOut
from app.services.asr import get_asr_service
from app.services.llm import _detect_translation_intent, get_llm_service
from app.services.platform_knowledge import answer_platform_question
from app.services.rag import LinguisticRAGService
from app.services.storage import get_storage_service
from app.services.tts import get_tts_service

router = APIRouter(prefix="/api/voice", tags=["Module vocal KWAN"])


@router.get("/corpus-stats/{language_slug}")
def get_voice_corpus_stats(language_slug: str, db: Session = Depends(get_db)):
    lang = db.query(Language).filter(Language.slug == language_slug).first()
    if not lang:
        raise HTTPException(status_code=404, detail="Langue introuvable.")
    total_samples = (
        db.query(AudioRecording)
        .filter(AudioRecording.language_id == lang.id)
        .count()
    )
    validated_samples = (
        db.query(AudioRecording)
        .filter(
            AudioRecording.language_id == lang.id,
            AudioRecording.workflow_status.in_(
                [WorkflowStatus.VALIDE.value, WorkflowStatus.PUBLIE.value]
            ),
        )
        .count()
    )
    return {
        "language_slug": lang.slug,
        "language_name": lang.name,
        "total_samples": total_samples,
        "validated_samples": validated_samples,
    }


@router.post("/converse", response_model=VoiceConverseOut)
async def voice_converse(
    file: UploadFile = File(...),
    language_slug: str = Form("tagbana"),
    variety_slug: Optional[str] = Form(None),
    fallback_text: Optional[str] = Form(None),
    client_session_id: Optional[str] = Form(None),
    consent_corpus_collection: bool = Form(True),
    db: Session = Depends(get_db),
):
    lang = db.query(Language).filter(Language.slug == language_slug).first()
    if not lang:
        raise HTTPException(status_code=404, detail="Langue sélectionnée introuvable.")

    variety = None
    if variety_slug:
        variety = (
            db.query(DialectVariety)
            .filter(DialectVariety.language_id == lang.id, DialectVariety.slug == variety_slug)
            .first()
        )

    audio_bytes = await file.read()
    storage = get_storage_service()
    saved_path = storage.save_bytes(
        folder=f"audio/practice/{lang.slug}",
        filename=file.filename or "recording.webm",
        content=audio_bytes,
        content_type=file.content_type or "audio/webm",
    )
    uploaded_url = storage.get_public_url(saved_path)

    rec = AudioRecording(
        language_id=lang.id,
        variety_id=variety.id if variety else None,
        title=(
            f"Collecte vocale · {lang.name}"
            + (f" ({variety.name})" if variety else "")
            if consent_corpus_collection
            else f"Session privée · {lang.name}"
        ),
        storage_path=saved_path,
        mime_type=file.content_type or "audio/webm",
        recording_type="corpus_conversation" if consent_corpus_collection else "user_practice",
        workflow_status=WorkflowStatus.EN_ATTENTE_DE_VALIDATION.value,
    )
    db.add(rec)
    db.flush()

    asr = get_asr_service()
    asr_res = asr.transcribe(
        audio_bytes=audio_bytes,
        language_slug=lang.slug,
        variety_slug=variety.slug if variety else None,
        asr_available=lang.asr_available,
        fallback_text=fallback_text,
    )

    rag_query = asr_res.transcription.strip() or (fallback_text or "").strip()
    vocab_matches = []
    grammar_matches = []

    if rag_query:
        kwan_reply = answer_platform_question(db, rag_query, lang.slug)
        if not kwan_reply:
            rag = LinguisticRAGService()
            rag_res = rag.retrieve(
                db=db,
                query=rag_query,
                language_slug=lang.slug,
                variety_slug=variety.slug if variety else None,
            )
            vocab_matches = rag_res["vocab_matches"]
            grammar_matches = rag_res["grammar_matches"]

            llm = get_llm_service()
            kwan_reply = llm.generate_grounded_reply(
                user_query=rag_query,
                language_name=lang.name,
                variety_name=variety.name if variety else None,
                cultural_notes=lang.cultural_notes,
                vocab_matches=vocab_matches,
                grammar_matches=grammar_matches,
                is_translation_request=_detect_translation_intent(rag_query),
                language_slug=lang.slug,
            )
    else:
        opener = {
            "tagbana": "Fo gnin nän !",
            "baoule": "Agnia ô ! Akwaba !",
            "dioula": "I ni ce !",
            "djimini": "N'ba !",
            "mangoro": "I ni ce !",
            "djamala": "N'ba !",
            "bete": "Akwaba !",
        }.get(lang.slug, "Bonjour !")
        scope = f"{lang.name} ({variety.name})" if variety else lang.name
        kwan_reply = (
            f"{opener} {asr_res.diagnostic_message or ''}\n\n"
            f"Par exemple, en {scope}, vous pouvez me demander : « Comment dit-on bonjour le matin ? », "
            f"« Parle-moi de la culture », ou « Quelles sont les leçons disponibles ? »."
        ).strip()

    citations = [
        VerifiedCitation(
            vocabulary_id=m["entry"].id,
            term_native=m["entry"].term_native,
            translation_fr=m["entry"].translation_fr,
            variety_name=m["entry"].variety.name if m["entry"].variety else None,
            source_title=m["entry"].source.title if m["entry"].source else None,
            audio_url=m["audio_url"],
            has_native_audio=m["has_native_audio"],
            score=m["score"],
        )
        for m in vocab_matches
    ]
    matched_native_url = next((c.audio_url for c in citations if c.audio_url), None)

    tts = get_tts_service()
    tts_res = tts.synthesize_or_lookup(
        text=kwan_reply,
        language_slug=lang.slug,
        variety_slug=variety.slug if variety else None,
        tts_available=lang.tts_available,
        matched_native_audio_url=matched_native_url,
    )

    db.add(
        ConversationLog(
            client_session_id=client_session_id,
            language_slug=lang.slug,
            variety_slug=variety.slug if variety else None,
            interaction_mode="voice",
            user_message=rag_query or f"[Audio {len(audio_bytes)} octets]",
            assistant_reply=kwan_reply,
            verified_only=True,
        )
    )
    db.commit()

    verified_found = len(vocab_matches) > 0
    unverified_warning = None
    if rag_query and not verified_found and _detect_translation_intent(rag_query):
        unverified_warning = f"Aucune traduction vérifiée trouvée pour « {rag_query} » en {lang.name}."

    corpus_samples_count = (
        db.query(AudioRecording).filter(AudioRecording.language_id == lang.id).count()
    )

    return VoiceConverseOut(
        recording_id=rec.id,
        uploaded_audio_url=uploaded_url,
        transcription=asr_res.transcription or "Prise vocale reçue (en cours d'apprentissage du corpus)",
        asr_status=asr_res.status,
        asr_provider=asr_res.provider,
        asr_supported_for_language=asr_res.supported_for_language,
        kwan_reply=kwan_reply,
        tts_status=tts_res.status,
        tts_audio_url=tts_res.audio_url,
        verified_translation_found=verified_found,
        unverified_warning=unverified_warning,
        citations=citations,
        corpus_collected=consent_corpus_collection,
        corpus_samples_count=corpus_samples_count,
    )

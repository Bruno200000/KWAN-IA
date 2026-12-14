from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import ConversationLog
from app.schemas import ChatRequestIn, ChatResponseOut, VerifiedCitation
from app.services.llm import _detect_translation_intent, get_llm_service
from app.services.platform_knowledge import answer_platform_question
from app.services.rag import LinguisticRAGService

router = APIRouter(prefix="/api/chat", tags=["Assistant conversationnel KWAN"])


@router.post("", response_model=ChatResponseOut)
def chat_with_kwan(payload: ChatRequestIn, db: Session = Depends(get_db)):
    rag = LinguisticRAGService()
    rag_res = rag.retrieve(
        db=db,
        query=payload.message,
        language_slug=payload.language_slug,
        variety_slug=payload.variety_slug,
    )
    lang = rag_res["language"]
    if not lang:
        raise HTTPException(status_code=404, detail="Langue sélectionnée introuvable.")

    variety = rag_res["variety"]
    vocab_matches = rag_res["vocab_matches"]
    grammar_matches = rag_res["grammar_matches"]
    is_translation_req = _detect_translation_intent(payload.message)

    reply = answer_platform_question(db, payload.message, lang.slug)
    if reply:
        vocab_matches = []
        grammar_matches = []
    else:
        llm = get_llm_service()
        reply = llm.generate_grounded_reply(
            user_query=payload.message,
            language_name=lang.name,
            variety_name=variety.name if variety else None,
            cultural_notes=lang.cultural_notes,
            vocab_matches=vocab_matches,
            grammar_matches=grammar_matches,
            is_translation_request=is_translation_req,
            language_slug=lang.slug,
        )

    verified_found = len(vocab_matches) > 0
    unverified_warning = None
    if not verified_found and is_translation_req:
        unverified_warning = (
            f"Traduction non vérifiée : aucune correspondance attestée dans le corpus {lang.name} "
            f"pour cette formulation."
        )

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

    suggested_audio = next((c.audio_url for c in citations if c.audio_url), None)

    db.add(
        ConversationLog(
            client_session_id=payload.client_session_id,
            language_slug=lang.slug,
            variety_slug=variety.slug if variety else None,
            interaction_mode="text",
            user_message=payload.message,
            assistant_reply=reply,
            verified_only=True,
        )
    )
    db.commit()

    return ChatResponseOut(
        reply=reply,
        language_slug=lang.slug,
        variety_slug=variety.slug if variety else None,
        verified_translation_found=verified_found,
        unverified_warning=unverified_warning,
        citations=citations,
        suggested_audio_url=suggested_audio,
        tts_mode="native_audio" if suggested_audio else "french_browser_guide",
    )

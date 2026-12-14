import hashlib
import math
import re
import unicodedata
from typing import List, Optional, Tuple

from sqlalchemy.orm import Session, joinedload

from app.models import (
    AudioRecording,
    DialectVariety,
    GrammarRule,
    Language,
    VocabularyEntry,
    WorkflowStatus,
)
from app.services.storage import get_storage_service


VECTOR_DIM = 256


def _normalize_text(text: str) -> str:
    nfkd = unicodedata.normalize("NFKD", text.lower())
    without_accents = "".join(c for c in nfkd if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9'\s]", " ", without_accents)


def _tokenize(text: str) -> List[str]:
    norm = _normalize_text(text)
    tokens = [t for t in norm.split() if len(t) >= 2]
    # Also add character 3-grams for fuzzy phonetic/morphological matching
    ngrams: List[str] = []
    for tok in tokens:
        if len(tok) >= 3:
            for i in range(len(tok) - 2):
                ngrams.append(tok[i : i + 3])
    return tokens + ngrams


def compute_text_embedding(text: str, dim: int = VECTOR_DIM) -> List[float]:
    """
    Génère un vecteur normalisé de dimension fixe (256) compatible avec pgvector `vector(256)`
    et SQLite JSON, sans dépendance externe. Peut être remplacé par un modèle d'embedding multilingue.
    """
    vec = [0.0] * dim
    tokens = _tokenize(text)
    if not tokens:
        return vec
    for tok in tokens:
        digest = hashlib.blake2b(tok.encode("utf-8"), digest_size=8).digest()
        bucket = int.from_bytes(digest[:4], "little") % dim
        sign = 1.0 if (digest[4] % 2 == 0) else -1.0
        weight = 2.0 if len(tok) > 3 else 0.7
        vec[bucket] += sign * weight

    norm = math.sqrt(sum(v * v for v in vec))
    if norm > 0:
        vec = [round(v / norm, 6) for v in vec]
    return vec


def cosine_similarity(a: Optional[List[float]], b: Optional[List[float]]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0 or nb == 0:
        return 0.0
    return dot / (na * nb)


class LinguisticRAGService:
    """
    Moteur RAG strictement ancré sur la base documentaire linguistique vérifiée (VALIDE / PUBLIE).
    Ne mélange jamais les variétés dialectales automatiquement et ne fabrique jamais de traduction.
    """

    def retrieve(
        self,
        db: Session,
        query: str,
        language_slug: str,
        variety_slug: Optional[str] = None,
        top_k: int = 5,
    ) -> dict:
        lang = db.query(Language).filter(Language.slug == language_slug).first()
        if not lang:
            return {"language": None, "variety": None, "vocab_matches": [], "grammar_matches": []}

        variety = None
        if variety_slug:
            variety = (
                db.query(DialectVariety)
                .filter(DialectVariety.language_id == lang.id, DialectVariety.slug == variety_slug)
                .first()
            )

        allowed_statuses = [WorkflowStatus.VALIDE.value, WorkflowStatus.PUBLIE.value]

        vocab_q = (
            db.query(VocabularyEntry)
            .options(
                joinedload(VocabularyEntry.variety),
                joinedload(VocabularyEntry.source),
                joinedload(VocabularyEntry.audio_recordings),
            )
            .filter(
                VocabularyEntry.language_id == lang.id,
                VocabularyEntry.workflow_status.in_(allowed_statuses),
            )
        )
        # Strict dialect isolation when a specific variety is requested (still allow general language-level entries with variety_id IS NULL)
        if variety:
            vocab_q = vocab_q.filter(
                (VocabularyEntry.variety_id == variety.id) | (VocabularyEntry.variety_id.is_(None))
            )

        entries = vocab_q.all()
        query_vec = compute_text_embedding(query)
        query_tokens = set(_normalize_text(query).split())

        scored_vocab: List[Tuple[float, VocabularyEntry]] = []
        for entry in entries:
            doc_text = " ".join(
                filter(
                    None,
                    [
                        entry.term_native,
                        entry.translation_fr,
                        entry.literal_meaning_fr,
                        entry.usage_context,
                        entry.cultural_note,
                        entry.category,
                    ],
                )
            )
            entry_vec = entry.embedding_json or compute_text_embedding(doc_text)
            sim = cosine_similarity(query_vec, entry_vec)

            # Lexical overlap boost for exact word hits in French or native term
            doc_tokens = set(_normalize_text(doc_text).split())
            overlap = len(query_tokens & doc_tokens)
            lexical_boost = 0.28 * overlap if overlap else 0.0
            norm_q = _normalize_text(query).strip()
            exact_phrase_boost = (
                0.45
                if (
                    norm_q
                    and (
                        _normalize_text(entry.translation_fr) in norm_q
                        or _normalize_text(entry.term_native) in norm_q
                        or norm_q in _normalize_text(entry.translation_fr)
                    )
                )
                else 0.0
            )
            total_score = round(sim + lexical_boost + exact_phrase_boost, 4)
            if total_score >= 0.22:
                scored_vocab.append((total_score, entry))

        scored_vocab.sort(key=lambda item: item[0], reverse=True)
        top_vocab = scored_vocab[:top_k]

        grammar_q = db.query(GrammarRule).filter(
            GrammarRule.language_id == lang.id,
            GrammarRule.workflow_status.in_(allowed_statuses),
        )
        if variety:
            grammar_q = grammar_q.filter(
                (GrammarRule.variety_id == variety.id) | (GrammarRule.variety_id.is_(None))
            )
        grammar_rules = grammar_q.all()
        scored_grammar: List[Tuple[float, GrammarRule]] = []
        for rule in grammar_rules:
            rule_text = f"{rule.title} {rule.summary}"
            rule_vec = rule.embedding_json or compute_text_embedding(rule_text)
            sim = cosine_similarity(query_vec, rule_vec)
            overlap = len(query_tokens & set(_normalize_text(rule_text).split()))
            score = round(sim + 0.2 * overlap, 4)
            if score >= 0.20:
                scored_grammar.append((score, rule))
        scored_grammar.sort(key=lambda item: item[0], reverse=True)

        storage = get_storage_service()
        formatted_vocab = []
        for score, entry in top_vocab:
            valid_audio: Optional[AudioRecording] = next(
                (
                    a
                    for a in entry.audio_recordings
                    if a.workflow_status in allowed_statuses and a.recording_type == "native_speaker"
                ),
                None,
            )
            formatted_vocab.append(
                {
                    "score": score,
                    "entry": entry,
                    "audio_url": storage.get_public_url(valid_audio.storage_path) if valid_audio else None,
                    "has_native_audio": valid_audio is not None,
                }
            )

        return {
            "language": lang,
            "variety": variety,
            "vocab_matches": formatted_vocab,
            "grammar_matches": [r for _, r in scored_grammar[:3]],
        }

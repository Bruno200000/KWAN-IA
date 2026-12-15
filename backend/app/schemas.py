from datetime import datetime
from typing import Any, List, Optional
from pydantic import BaseModel, Field, field_validator


class DialectVarietyOut(BaseModel):
    id: str
    language_id: str
    slug: str
    name: str
    locality: str
    description: Optional[str] = None
    workflow_status: str

    model_config = {"from_attributes": True}


class AudioRecordingOut(BaseModel):
    id: str
    language_id: str
    variety_id: Optional[str] = None
    vocabulary_id: Optional[str] = None
    title: str
    audio_url: str
    mime_type: str
    duration_seconds: Optional[float] = None
    recording_type: str
    workflow_status: str

    model_config = {"from_attributes": True}


class VocabularyEntryOut(BaseModel):
    id: str
    language_id: str
    variety_id: Optional[str] = None
    variety_name: Optional[str] = None
    category: str
    term_native: str
    phonetic_ipa: Optional[str] = None
    translation_fr: str
    literal_meaning_fr: Optional[str] = None
    usage_context: Optional[str] = None
    cultural_note: Optional[str] = None
    part_of_speech: Optional[str] = None
    workflow_status: str
    source_title: Optional[str] = None
    audio_url: Optional[str] = None
    has_native_audio: bool = False


class GrammarRuleOut(BaseModel):
    id: str
    language_id: str
    variety_id: Optional[str] = None
    title: str
    summary: str
    examples_json: List[Any] = Field(default_factory=list)
    workflow_status: str


class DocumentarySourceOut(BaseModel):
    id: str
    language_id: str
    title: str
    authors: Optional[str] = None
    publication_year: Optional[int] = None
    source_type: str
    reference_url: Optional[str] = None
    notes: Optional[str] = None
    workflow_status: str

    model_config = {"from_attributes": True}


class LanguageSummaryOut(BaseModel):
    id: str
    slug: str
    name: str
    endonym: Optional[str] = None
    iso_code: Optional[str] = None
    linguistic_family: str
    primary_region: str
    description: str
    cultural_notes: Optional[str] = None
    is_featured: bool
    badge_text: Optional[str] = None
    workflow_status: str
    asr_available: bool
    tts_available: bool
    lessons_count: int = 0
    vocabulary_count: int = 0
    varieties: List[DialectVarietyOut] = Field(default_factory=list)
    sample_audio_url: Optional[str] = None
    sample_phrase: Optional[str] = None
    sample_translation: Optional[str] = None


class LanguageDetailOut(LanguageSummaryOut):
    grammar_rules: List[GrammarRuleOut] = Field(default_factory=list)
    documentary_sources: List[DocumentarySourceOut] = Field(default_factory=list)
    contributors: List[dict] = Field(default_factory=list)


class LessonOut(BaseModel):
    id: str
    language_id: str
    variety_id: Optional[str] = None
    level: int
    level_label: str
    title: str
    description: str
    order_index: int
    estimated_minutes: int
    workflow_status: str
    items: List[VocabularyEntryOut] = Field(default_factory=list)
    quiz_id: Optional[str] = None


class QuizQuestionOut(BaseModel):
    id: str
    question_fr: str
    options_json: List[str]
    correct_option_index: int
    explanation_fr: Optional[str] = None
    vocabulary_id: Optional[str] = None


class QuizOut(BaseModel):
    id: str
    lesson_id: Optional[str] = None
    language_id: str
    title: str
    level: int
    workflow_status: str
    questions: List[QuizQuestionOut] = Field(default_factory=list)


class QuizSubmissionIn(BaseModel):
    client_session_id: Optional[str] = None
    answers: List[int]


class QuizResultOut(BaseModel):
    score: int
    total: int
    percentage: int
    details: List[dict]


class ProgressUpdateIn(BaseModel):
    client_session_id: Optional[str] = None
    language_slug: str
    lesson_id: Optional[str] = None
    vocabulary_id: Optional[str] = None
    mastery_delta: int = 25


class ChatRequestIn(BaseModel):
    message: str
    language_slug: str = "tagbana"
    variety_slug: Optional[str] = None
    client_session_id: Optional[str] = None


class VerifiedCitation(BaseModel):
    vocabulary_id: str
    term_native: str
    translation_fr: str
    variety_name: Optional[str] = None
    source_title: Optional[str] = None
    audio_url: Optional[str] = None
    has_native_audio: bool = False
    score: float


class ChatResponseOut(BaseModel):
    reply: str
    language_slug: str
    variety_slug: Optional[str] = None
    verified_translation_found: bool
    unverified_warning: Optional[str] = None
    citations: List[VerifiedCitation] = Field(default_factory=list)
    suggested_audio_url: Optional[str] = None
    tts_mode: str = "french_browser_guide"


class VoiceConverseOut(BaseModel):
    recording_id: str
    uploaded_audio_url: str
    transcription: str
    asr_status: str
    asr_provider: str
    asr_supported_for_language: bool
    kwan_reply: str
    tts_status: str
    tts_audio_url: Optional[str] = None
    verified_translation_found: bool
    unverified_warning: Optional[str] = None
    citations: List[VerifiedCitation] = Field(default_factory=list)
    corpus_collected: bool = True
    corpus_samples_count: int = 0


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: dict


class RegistrationOut(BaseModel):
    access_token: Optional[str] = None
    token_type: str = "bearer"
    user: dict
    pending_approval: bool = False


class UserRegisterIn(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    full_name: str = Field(min_length=1, max_length=160)
    password: str = Field(min_length=12, max_length=72)
    role: str = "learner"
    preferred_language_slug: str = "tagbana"

    @field_validator("password")
    @classmethod
    def validate_password_bytes(cls, password: str) -> str:
        if len(password.encode("utf-8")) > 72:
            raise ValueError("Le mot de passe ne peut pas dépasser 72 octets.")
        return password


class UserLoginIn(BaseModel):
    email: str
    password: str


# Admin Schemas
class LanguageCreateIn(BaseModel):
    slug: str
    name: str
    endonym: Optional[str] = None
    iso_code: Optional[str] = None
    linguistic_family: str
    primary_region: str
    description: str
    cultural_notes: Optional[str] = None
    is_featured: bool = False
    badge_text: Optional[str] = None
    workflow_status: str = "BROUILLON"
    asr_available: bool = False
    tts_available: bool = False


class VarietyCreateIn(BaseModel):
    language_id: str
    slug: str
    name: str
    locality: str
    description: Optional[str] = None
    workflow_status: str = "BROUILLON"


class VocabularyCreateIn(BaseModel):
    language_id: str
    variety_id: Optional[str] = None
    category: str = "mot"
    term_native: str
    phonetic_ipa: Optional[str] = None
    translation_fr: str
    literal_meaning_fr: Optional[str] = None
    usage_context: Optional[str] = None
    cultural_note: Optional[str] = None
    part_of_speech: Optional[str] = None
    source_id: Optional[str] = None
    contributor_id: Optional[str] = None
    workflow_status: str = "BROUILLON"


class GrammarRuleCreateIn(BaseModel):
    language_id: str
    variety_id: Optional[str] = None
    title: str
    summary: str
    examples_json: List[dict] = Field(default_factory=list)
    source_id: Optional[str] = None
    workflow_status: str = "BROUILLON"


class DocumentarySourceCreateIn(BaseModel):
    language_id: str
    title: str
    authors: Optional[str] = None
    publication_year: Optional[int] = None
    source_type: str = "Etude linguistique"
    reference_url: Optional[str] = None
    notes: Optional[str] = None
    workflow_status: str = "VALIDE"


class ContributorCreateIn(BaseModel):
    full_name: str
    language_id: Optional[str] = None
    variety_id: Optional[str] = None
    origin_locality: Optional[str] = None
    role_title: str = "Locuteur natif validateur"
    is_verified: bool = True


class LessonCreateIn(BaseModel):
    language_id: str
    variety_id: Optional[str] = None
    level: int = 1
    title: str
    description: str
    order_index: int = 1
    estimated_minutes: int = 10
    vocabulary_ids: List[str] = Field(default_factory=list)
    workflow_status: str = "BROUILLON"


class QuizCreateIn(BaseModel):
    language_id: str
    lesson_id: Optional[str] = None
    title: str
    level: int = 1
    workflow_status: str = "BROUILLON"
    questions: List[dict] = Field(default_factory=list)


class WorkflowTransitionIn(BaseModel):
    target_status: str

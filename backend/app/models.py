import uuid
from datetime import datetime, timezone
from enum import Enum
from typing import List, Optional

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def new_uuid() -> str:
    return str(uuid.uuid4())


class WorkflowStatus(str, Enum):
    BROUILLON = "BROUILLON"
    EN_ATTENTE_DE_VALIDATION = "EN_ATTENTE_DE_VALIDATION"
    VALIDE = "VALIDE"
    PUBLIE = "PUBLIE"


ALLOWED_WORKFLOW_TRANSITIONS = {
    WorkflowStatus.BROUILLON.value: {
        WorkflowStatus.EN_ATTENTE_DE_VALIDATION.value,
        WorkflowStatus.BROUILLON.value,
    },
    WorkflowStatus.EN_ATTENTE_DE_VALIDATION.value: {
        WorkflowStatus.VALIDE.value,
        WorkflowStatus.BROUILLON.value,
    },
    WorkflowStatus.VALIDE.value: {
        WorkflowStatus.PUBLIE.value,
        WorkflowStatus.EN_ATTENTE_DE_VALIDATION.value,
    },
    WorkflowStatus.PUBLIE.value: {
        WorkflowStatus.VALIDE.value,
        WorkflowStatus.BROUILLON.value,
    },
}


class Language(Base):
    __tablename__ = "languages"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    slug: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    endonym: Mapped[Optional[str]] = mapped_column(String(120))
    iso_code: Mapped[Optional[str]] = mapped_column(String(16))
    linguistic_family: Mapped[str] = mapped_column(String(160), nullable=False)
    primary_region: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    cultural_notes: Mapped[Optional[str]] = mapped_column(Text)
    is_featured: Mapped[bool] = mapped_column(Boolean, default=False)
    badge_text: Mapped[Optional[str]] = mapped_column(String(80))
    workflow_status: Mapped[str] = mapped_column(
        String(40), nullable=False, default=WorkflowStatus.BROUILLON.value
    )
    asr_available: Mapped[bool] = mapped_column(Boolean, default=False)
    tts_available: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, onupdate=utc_now
    )

    varieties: Mapped[List["DialectVariety"]] = relationship(
        back_populates="language", cascade="all, delete-orphan"
    )
    vocabulary_entries: Mapped[List["VocabularyEntry"]] = relationship(
        back_populates="language", cascade="all, delete-orphan"
    )
    grammar_rules: Mapped[List["GrammarRule"]] = relationship(
        back_populates="language", cascade="all, delete-orphan"
    )
    documentary_sources: Mapped[List["DocumentarySource"]] = relationship(
        back_populates="language", cascade="all, delete-orphan"
    )
    lessons: Mapped[List["Lesson"]] = relationship(
        back_populates="language", cascade="all, delete-orphan"
    )
    quizzes: Mapped[List["Quiz"]] = relationship(
        back_populates="language", cascade="all, delete-orphan"
    )
    audio_recordings: Mapped[List["AudioRecording"]] = relationship(
        back_populates="language", cascade="all, delete-orphan"
    )


class DialectVariety(Base):
    __tablename__ = "dialect_varieties"
    __table_args__ = (UniqueConstraint("language_id", "slug", name="uq_language_variety_slug"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    language_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("languages.id", ondelete="CASCADE"), nullable=False
    )
    slug: Mapped[str] = mapped_column(String(64), nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    locality: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text)
    workflow_status: Mapped[str] = mapped_column(
        String(40), nullable=False, default=WorkflowStatus.BROUILLON.value
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)

    language: Mapped["Language"] = relationship(back_populates="varieties")
    vocabulary_entries: Mapped[List["VocabularyEntry"]] = relationship(back_populates="variety")


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    full_name: Mapped[str] = mapped_column(String(160), nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(32), nullable=False, default="learner")
    preferred_language_slug: Mapped[str] = mapped_column(String(64), default="tagbana")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


class Contributor(Base):
    __tablename__ = "contributors"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    user_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL")
    )
    full_name: Mapped[str] = mapped_column(String(160), nullable=False)
    language_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("languages.id", ondelete="SET NULL")
    )
    variety_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("dialect_varieties.id", ondelete="SET NULL")
    )
    origin_locality: Mapped[Optional[str]] = mapped_column(String(160))
    role_title: Mapped[str] = mapped_column(String(120), default="Locuteur natif validateur")
    is_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


class DocumentarySource(Base):
    __tablename__ = "documentary_sources"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    language_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("languages.id", ondelete="CASCADE"), nullable=False
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    authors: Mapped[Optional[str]] = mapped_column(String(255))
    publication_year: Mapped[Optional[int]] = mapped_column(Integer)
    source_type: Mapped[str] = mapped_column(String(80), default="Etude linguistique")
    reference_url: Mapped[Optional[str]] = mapped_column(Text)
    notes: Mapped[Optional[str]] = mapped_column(Text)
    workflow_status: Mapped[str] = mapped_column(
        String(40), nullable=False, default=WorkflowStatus.VALIDE.value
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)

    language: Mapped["Language"] = relationship(back_populates="documentary_sources")


class VocabularyEntry(Base):
    __tablename__ = "vocabulary_entries"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    language_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("languages.id", ondelete="CASCADE"), nullable=False
    )
    variety_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("dialect_varieties.id", ondelete="SET NULL")
    )
    category: Mapped[str] = mapped_column(String(40), nullable=False, default="mot")
    term_native: Mapped[str] = mapped_column(String(255), nullable=False)
    phonetic_ipa: Mapped[Optional[str]] = mapped_column(String(255))
    translation_fr: Mapped[str] = mapped_column(Text, nullable=False)
    literal_meaning_fr: Mapped[Optional[str]] = mapped_column(Text)
    usage_context: Mapped[Optional[str]] = mapped_column(Text)
    cultural_note: Mapped[Optional[str]] = mapped_column(Text)
    part_of_speech: Mapped[Optional[str]] = mapped_column(String(64))
    source_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("documentary_sources.id", ondelete="SET NULL")
    )
    contributor_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("contributors.id", ondelete="SET NULL")
    )
    validated_by_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL")
    )
    workflow_status: Mapped[str] = mapped_column(
        String(40), nullable=False, default=WorkflowStatus.BROUILLON.value
    )
    embedding_json: Mapped[Optional[list]] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, onupdate=utc_now
    )

    language: Mapped["Language"] = relationship(back_populates="vocabulary_entries")
    variety: Mapped[Optional["DialectVariety"]] = relationship(back_populates="vocabulary_entries")
    source: Mapped[Optional["DocumentarySource"]] = relationship()
    contributor: Mapped[Optional["Contributor"]] = relationship()
    audio_recordings: Mapped[List["AudioRecording"]] = relationship(back_populates="vocabulary")


class GrammarRule(Base):
    __tablename__ = "grammar_rules"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    language_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("languages.id", ondelete="CASCADE"), nullable=False
    )
    variety_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("dialect_varieties.id", ondelete="SET NULL")
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    examples_json: Mapped[list] = mapped_column(JSON, default=list)
    source_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("documentary_sources.id", ondelete="SET NULL")
    )
    workflow_status: Mapped[str] = mapped_column(
        String(40), nullable=False, default=WorkflowStatus.BROUILLON.value
    )
    embedding_json: Mapped[Optional[list]] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)

    language: Mapped["Language"] = relationship(back_populates="grammar_rules")


class AudioRecording(Base):
    __tablename__ = "audio_recordings"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    language_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("languages.id", ondelete="CASCADE"), nullable=False
    )
    variety_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("dialect_varieties.id", ondelete="SET NULL")
    )
    vocabulary_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("vocabulary_entries.id", ondelete="SET NULL")
    )
    contributor_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("contributors.id", ondelete="SET NULL")
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    storage_path: Mapped[str] = mapped_column(Text, nullable=False)
    mime_type: Mapped[str] = mapped_column(String(80), default="audio/wav")
    duration_seconds: Mapped[Optional[float]] = mapped_column(Float)
    recording_type: Mapped[str] = mapped_column(String(40), default="native_speaker")
    workflow_status: Mapped[str] = mapped_column(
        String(40), nullable=False, default=WorkflowStatus.EN_ATTENTE_DE_VALIDATION.value
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)

    language: Mapped["Language"] = relationship(back_populates="audio_recordings")
    vocabulary: Mapped[Optional["VocabularyEntry"]] = relationship(back_populates="audio_recordings")


class Lesson(Base):
    __tablename__ = "lessons"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    language_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("languages.id", ondelete="CASCADE"), nullable=False
    )
    variety_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("dialect_varieties.id", ondelete="SET NULL")
    )
    level: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    order_index: Mapped[int] = mapped_column(Integer, default=1)
    estimated_minutes: Mapped[int] = mapped_column(Integer, default=10)
    workflow_status: Mapped[str] = mapped_column(
        String(40), nullable=False, default=WorkflowStatus.PUBLIE.value
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)

    language: Mapped["Language"] = relationship(back_populates="lessons")
    items: Mapped[List["LessonItem"]] = relationship(
        back_populates="lesson", cascade="all, delete-orphan", order_by="LessonItem.order_index"
    )
    quizzes: Mapped[List["Quiz"]] = relationship(back_populates="lesson")


class LessonItem(Base):
    __tablename__ = "lesson_items"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    lesson_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("lessons.id", ondelete="CASCADE"), nullable=False
    )
    vocabulary_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("vocabulary_entries.id", ondelete="CASCADE"), nullable=False
    )
    order_index: Mapped[int] = mapped_column(Integer, default=1)

    lesson: Mapped["Lesson"] = relationship(back_populates="items")
    vocabulary: Mapped["VocabularyEntry"] = relationship()


class Quiz(Base):
    __tablename__ = "quizzes"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    lesson_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("lessons.id", ondelete="CASCADE")
    )
    language_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("languages.id", ondelete="CASCADE"), nullable=False
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    level: Mapped[int] = mapped_column(Integer, default=1)
    workflow_status: Mapped[str] = mapped_column(
        String(40), nullable=False, default=WorkflowStatus.PUBLIE.value
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)

    language: Mapped["Language"] = relationship(back_populates="quizzes")
    lesson: Mapped[Optional["Lesson"]] = relationship(back_populates="quizzes")
    questions: Mapped[List["QuizQuestion"]] = relationship(
        back_populates="quiz", cascade="all, delete-orphan"
    )


class QuizQuestion(Base):
    __tablename__ = "quiz_questions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    quiz_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("quizzes.id", ondelete="CASCADE"), nullable=False
    )
    question_fr: Mapped[str] = mapped_column(Text, nullable=False)
    options_json: Mapped[list] = mapped_column(JSON, nullable=False)
    correct_option_index: Mapped[int] = mapped_column(Integer, nullable=False)
    explanation_fr: Mapped[Optional[str]] = mapped_column(Text)
    vocabulary_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("vocabulary_entries.id", ondelete="SET NULL")
    )

    quiz: Mapped["Quiz"] = relationship(back_populates="questions")


class UserProgress(Base):
    __tablename__ = "user_progress"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    user_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE")
    )
    client_session_id: Mapped[Optional[str]] = mapped_column(String(120), index=True)
    language_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("languages.id", ondelete="CASCADE"), nullable=False
    )
    lesson_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("lessons.id", ondelete="CASCADE")
    )
    vocabulary_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("vocabulary_entries.id", ondelete="CASCADE")
    )
    mastery_score: Mapped[int] = mapped_column(Integer, default=0)
    review_count: Mapped[int] = mapped_column(Integer, default=0)
    last_reviewed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    next_review_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


class ConversationLog(Base):
    __tablename__ = "conversation_logs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    client_session_id: Mapped[Optional[str]] = mapped_column(String(120), index=True)
    language_slug: Mapped[str] = mapped_column(String(64), nullable=False)
    variety_slug: Mapped[Optional[str]] = mapped_column(String(64))
    interaction_mode: Mapped[str] = mapped_column(String(32), default="text")
    user_message: Mapped[str] = mapped_column(Text, nullable=False)
    assistant_reply: Mapped[str] = mapped_column(Text, nullable=False)
    verified_only: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)

from datetime import datetime, timedelta, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import (
    Language,
    Lesson,
    LessonItem,
    Quiz,
    User,
    UserProgress,
    VocabularyEntry,
    WorkflowStatus,
)
from app.routers.auth import get_optional_user
from app.routers.languages import PUBLIC_STATUSES, _serialize_vocab
from app.schemas import (
    LessonOut,
    ProgressUpdateIn,
    QuizOut,
    QuizQuestionOut,
    QuizResultOut,
    QuizSubmissionIn,
)

router = APIRouter(prefix="/api/learning", tags=["Espace Apprentissage"])

LEVEL_LABELS = {
    1: "Niveau 1 : Débutant",
    2: "Niveau 2 : Intermédiaire",
    3: "Niveau 3 : Avancé",
}


@router.get("/{language_slug}/lessons", response_model=List[LessonOut])
def get_lessons_for_language(
    language_slug: str,
    level: Optional[int] = Query(default=None),
    db: Session = Depends(get_db),
):
    lang = db.query(Language).filter(Language.slug == language_slug).first()
    if not lang:
        raise HTTPException(status_code=404, detail="Langue introuvable.")

    q = (
        db.query(Lesson)
        .options(
            joinedload(Lesson.items)
            .joinedload(LessonItem.vocabulary)
            .joinedload(VocabularyEntry.variety),
            joinedload(Lesson.items)
            .joinedload(LessonItem.vocabulary)
            .joinedload(VocabularyEntry.source),
            joinedload(Lesson.items)
            .joinedload(LessonItem.vocabulary)
            .joinedload(VocabularyEntry.audio_recordings),
            joinedload(Lesson.quizzes),
        )
        .filter(
            Lesson.language_id == lang.id,
            Lesson.workflow_status.in_(PUBLIC_STATUSES),
        )
    )
    if level in (1, 2, 3):
        q = q.filter(Lesson.level == level)

    lessons = q.order_by(Lesson.level.asc(), Lesson.order_index.asc()).all()
    results: List[LessonOut] = []
    for lesson in lessons:
        quiz = next(
            (qz for qz in lesson.quizzes if qz.workflow_status in PUBLIC_STATUSES),
            None,
        )
        results.append(
            LessonOut(
                id=lesson.id,
                language_id=lesson.language_id,
                variety_id=lesson.variety_id,
                level=lesson.level,
                level_label=LEVEL_LABELS.get(lesson.level, f"Niveau {lesson.level}"),
                title=lesson.title,
                description=lesson.description,
                order_index=lesson.order_index,
                estimated_minutes=lesson.estimated_minutes,
                workflow_status=lesson.workflow_status,
                items=[
                    _serialize_vocab(item.vocabulary)
                    for item in lesson.items
                    if item.vocabulary and item.vocabulary.workflow_status in PUBLIC_STATUSES
                ],
                quiz_id=quiz.id if quiz else None,
            )
        )
    return results


@router.get("/{language_slug}/quizzes", response_model=List[QuizOut])
def get_quizzes_for_language(language_slug: str, db: Session = Depends(get_db)):
    lang = db.query(Language).filter(Language.slug == language_slug).first()
    if not lang:
        raise HTTPException(status_code=404, detail="Langue introuvable.")

    quizzes = (
        db.query(Quiz)
        .options(joinedload(Quiz.questions))
        .filter(Quiz.language_id == lang.id, Quiz.workflow_status.in_(PUBLIC_STATUSES))
        .order_by(Quiz.level.asc())
        .all()
    )
    return [
        QuizOut(
            id=q.id,
            lesson_id=q.lesson_id,
            language_id=q.language_id,
            title=q.title,
            level=q.level,
            workflow_status=q.workflow_status,
            questions=[
                QuizQuestionOut(
                    id=qq.id,
                    question_fr=qq.question_fr,
                    options_json=qq.options_json,
                    correct_option_index=qq.correct_option_index,
                    explanation_fr=qq.explanation_fr,
                    vocabulary_id=qq.vocabulary_id,
                )
                for qq in q.questions
            ],
        )
        for q in quizzes
    ]


@router.post("/quizzes/{quiz_id}/submit", response_model=QuizResultOut)
def submit_quiz(
    quiz_id: str,
    payload: QuizSubmissionIn,
    user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    quiz = (
        db.query(Quiz)
        .options(joinedload(Quiz.questions))
        .filter(Quiz.id == quiz_id)
        .first()
    )
    if not quiz:
        raise HTTPException(status_code=404, detail="Quiz introuvable.")

    questions = quiz.questions
    if not questions:
        return QuizResultOut(score=0, total=0, percentage=0, details=[])

    score = 0
    details = []
    now = datetime.now(timezone.utc)
    for idx, q in enumerate(questions):
        chosen = payload.answers[idx] if idx < len(payload.answers) else -1
        is_correct = chosen == q.correct_option_index
        if is_correct:
            score += 1
        details.append(
            {
                "question_id": q.id,
                "chosen_index": chosen,
                "correct_index": q.correct_option_index,
                "is_correct": is_correct,
                "explanation_fr": q.explanation_fr,
            }
        )
        if q.vocabulary_id and (user or payload.client_session_id):
            prog = (
                db.query(UserProgress)
                .filter(
                    UserProgress.vocabulary_id == q.vocabulary_id,
                    UserProgress.user_id == user.id if user else UserProgress.client_session_id == payload.client_session_id,
                )
                .first()
            )
            delta = 35 if is_correct else 10
            if not prog:
                prog = UserProgress(
                    user_id=user.id if user else None,
                    client_session_id=payload.client_session_id,
                    language_id=quiz.language_id,
                    lesson_id=quiz.lesson_id,
                    vocabulary_id=q.vocabulary_id,
                    mastery_score=min(100, delta),
                    review_count=1,
                    last_reviewed_at=now,
                    next_review_at=now + timedelta(days=2 if is_correct else 1),
                )
                db.add(prog)
            else:
                prog.mastery_score = min(100, prog.mastery_score + delta)
                prog.review_count += 1
                prog.last_reviewed_at = now
                prog.next_review_at = now + timedelta(days=3 if is_correct else 1)

    db.commit()
    total = len(questions)
    return QuizResultOut(
        score=score,
        total=total,
        percentage=round((score / total) * 100),
        details=details,
    )


@router.post("/progress")
def record_progress(
    payload: ProgressUpdateIn,
    user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    lang = db.query(Language).filter(Language.slug == payload.language_slug).first()
    if not lang:
        raise HTTPException(status_code=404, detail="Langue introuvable.")

    if not user and not payload.client_session_id:
        raise HTTPException(status_code=400, detail="Identifiant utilisateur ou session requis.")

    q = db.query(UserProgress).filter(UserProgress.language_id == lang.id)
    if user:
        q = q.filter(UserProgress.user_id == user.id)
    else:
        q = q.filter(UserProgress.client_session_id == payload.client_session_id)

    if payload.vocabulary_id:
        q = q.filter(UserProgress.vocabulary_id == payload.vocabulary_id)
    elif payload.lesson_id:
        q = q.filter(UserProgress.lesson_id == payload.lesson_id, UserProgress.vocabulary_id.is_(None))

    prog = q.first()
    now = datetime.now(timezone.utc)
    if not prog:
        prog = UserProgress(
            user_id=user.id if user else None,
            client_session_id=payload.client_session_id,
            language_id=lang.id,
            lesson_id=payload.lesson_id,
            vocabulary_id=payload.vocabulary_id,
            mastery_score=max(0, min(100, payload.mastery_delta)),
            review_count=1,
            last_reviewed_at=now,
            next_review_at=now + timedelta(days=1),
        )
        db.add(prog)
    else:
        prog.mastery_score = max(0, min(100, prog.mastery_score + payload.mastery_delta))
        prog.review_count += 1
        prog.last_reviewed_at = now
        prog.next_review_at = now + timedelta(days=min(14, prog.review_count + 1))

    db.commit()
    return {
        "id": prog.id,
        "mastery_score": prog.mastery_score,
        "review_count": prog.review_count,
    }


@router.get("/{language_slug}/progress")
def get_learning_progress(
    language_slug: str,
    client_session_id: Optional[str] = Query(default=None),
    user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    lang = db.query(Language).filter(Language.slug == language_slug).first()
    if not lang:
        raise HTTPException(status_code=404, detail="Langue introuvable.")

    total_vocab = (
        db.query(VocabularyEntry)
        .filter(
            VocabularyEntry.language_id == lang.id,
            VocabularyEntry.workflow_status.in_(PUBLIC_STATUSES),
        )
        .count()
    )
    total_lessons = (
        db.query(Lesson)
        .filter(Lesson.language_id == lang.id, Lesson.workflow_status.in_(PUBLIC_STATUSES))
        .count()
    )

    if not user and not client_session_id:
        return {
            "language_slug": language_slug,
            "learned_words_count": 0,
            "total_vocab_count": total_vocab,
            "total_lessons_count": total_lessons,
            "average_mastery": 0,
            "review_items": [],
        }

    q = db.query(UserProgress).filter(UserProgress.language_id == lang.id)
    if user:
        q = q.filter(UserProgress.user_id == user.id)
    else:
        q = q.filter(UserProgress.client_session_id == client_session_id)

    records = q.order_by(UserProgress.last_reviewed_at.desc()).all()
    vocab_records = [r for r in records if r.vocabulary_id is not None]
    avg_mastery = (
        round(sum(r.mastery_score for r in vocab_records) / len(vocab_records))
        if vocab_records
        else 0
    )

    vocab_ids = [r.vocabulary_id for r in vocab_records]
    review_items = []
    if vocab_ids:
        entries = (
            db.query(VocabularyEntry)
            .options(
                joinedload(VocabularyEntry.variety),
                joinedload(VocabularyEntry.source),
                joinedload(VocabularyEntry.audio_recordings),
            )
            .filter(VocabularyEntry.id.in_(vocab_ids))
            .all()
        )
        entry_map = {e.id: e for e in entries}
        for rec in vocab_records:
            e = entry_map.get(rec.vocabulary_id)
            if e:
                serialized = _serialize_vocab(e).model_dump()
                serialized["mastery_score"] = rec.mastery_score
                serialized["review_count"] = rec.review_count
                review_items.append(serialized)

    return {
        "language_slug": language_slug,
        "learned_words_count": len(vocab_records),
        "total_vocab_count": total_vocab,
        "total_lessons_count": total_lessons,
        "average_mastery": avg_mastery,
        "review_items": review_items,
    }

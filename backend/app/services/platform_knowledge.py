import re
import unicodedata
from typing import Optional

from sqlalchemy.orm import Session

from app.models import DialectVariety, Language, Lesson, Quiz, WorkflowStatus


def _normalize(text: str) -> str:
    decomposed = unicodedata.normalize("NFKD", text.lower())
    without_accents = "".join(
        char for char in decomposed if not unicodedata.combining(char)
    )
    return re.sub(r"[^a-z0-9\s]", " ", without_accents)


def _contains_any(text: str, terms: set[str]) -> bool:
    words = set(text.split())
    return bool(words & terms)


def answer_platform_question(
    db: Session,
    query: str,
    language_slug: str,
) -> Optional[str]:
    """Answer platform questions from the published catalog and learning data."""
    normalized = _normalize(query)
    if any(
        phrase in normalized
        for phrase in (
            "comment dit",
            "comment on dit",
            "comment dire",
            "traduction",
            "traduire",
            "traduis",
            "signifie",
            "veut dire",
        )
    ):
        return None

    language_terms = {"langue", "langues", "linguistique"}
    question_terms = {
        "combien",
        "quelles",
        "quelle",
        "liste",
        "disponible",
        "disponibles",
        "propose",
        "offre",
        "parle",
        "integre",
        "integrees",
        "presente",
        "presentes",
        "supporte",
        "supported",
    }

    all_languages = db.query(Language).all()
    published_slugs = {
        language.slug
        for language in all_languages
        if language.workflow_status == WorkflowStatus.PUBLIE.value
    }
    asks_availability = _contains_any(
        normalized,
        {
            "disponible",
            "disponibles",
            "apprendre",
            "ici",
            "propose",
            "offre",
            "avez",
            "parle",
            "parler",
            "supporte",
        },
    )
    if asks_availability:
        for language in all_languages:
            if _normalize(language.name) in normalized or language.slug in normalized.split():
                if language.slug in published_slugs:
                    return f"Oui, le {language.name} est disponible sur KWAN IA."
                return f"Le {language.name} n'est pas encore publié sur KWAN IA."

    if _contains_any(normalized, language_terms) and _contains_any(normalized, question_terms):
        languages = sorted(
            (language for language in all_languages if language.slug in published_slugs),
            key=lambda language: (not language.is_featured, language.created_at),
        )
        names = ", ".join(language.name for language in languages)
        return (
            f"KWAN IA propose actuellement {len(languages)} langues publiées : {names}."
            if languages
            else "Aucune langue n'est actuellement publiée sur KWAN IA."
        )

    if _contains_any(normalized, {"variete", "varietes", "dialecte", "dialectes"}):
        language = db.query(Language).filter(Language.slug == language_slug).first()
        if not language:
            return None
        varieties = (
            db.query(DialectVariety)
            .filter(
                DialectVariety.language_id == language.id,
                DialectVariety.workflow_status.in_(
                    [WorkflowStatus.VALIDE.value, WorkflowStatus.PUBLIE.value]
                ),
            )
            .order_by(DialectVariety.created_at.asc())
            .all()
        )
        if not varieties:
            return f"Aucune variété publiée n'est encore répertoriée pour le {language.name}."
        return (
            f"Pour le {language.name}, la base répertorie "
            f"{len(varieties)} variété(s) publiée(s) : "
            + ", ".join(variety.name for variety in varieties)
            + "."
        )

    learning_terms = {
        "apprentissage",
        "apprendre",
        "cours",
        "lecon",
        "lecons",
        "quiz",
        "niveau",
        "niveaux",
        "exercice",
        "exercices",
    }
    if _contains_any(normalized, learning_terms):
        language = db.query(Language).filter(Language.slug == language_slug).first()
        if not language:
            return None

        lessons = (
            db.query(Lesson)
            .filter(
                Lesson.language_id == language.id,
                Lesson.workflow_status.in_(
                    [WorkflowStatus.VALIDE.value, WorkflowStatus.PUBLIE.value]
                ),
            )
            .order_by(Lesson.level.asc(), Lesson.order_index.asc())
            .all()
        )
        if _contains_any(normalized, {"quiz", "quizs"}):
            quizzes = (
                db.query(Quiz)
                .filter(
                    Quiz.language_id == language.id,
                    Quiz.workflow_status.in_(
                        [WorkflowStatus.VALIDE.value, WorkflowStatus.PUBLIE.value]
                    ),
                )
                .order_by(Quiz.level.asc())
                .all()
            )
            if not quizzes:
                return f"Aucun quiz n'est encore publié pour le {language.name}."
            return f"Quiz publiés en {language.name} : " + ", ".join(
                quiz.title for quiz in quizzes
            ) + "."

        levels = sorted({lesson.level for lesson in lessons})
        if not lessons:
            return f"Aucune leçon n'est encore publiée pour le {language.name}."
        if _contains_any(normalized, {"cours", "lecon", "lecons"}):
            return (
                f"Voici les {len(lessons)} leçons publiées en {language.name} : "
                + ", ".join(lesson.title for lesson in lessons)
                + "."
            )
        level_text = ", ".join(str(level) for level in levels)
        return (
            f"La base contient {len(lessons)} leçon(s) publiée(s) en {language.name}, "
            f"réparties sur les niveaux {level_text}."
        )

    if _contains_any(normalized, {"mission", "objectif", "objectifs", "pourquoi"}):
        return (
            "La mission de KWAN IA est de documenter, préserver et transmettre les langues "
            "ivoiriennes. La plateforme s'appuie sur des contenus linguistiques publiés et "
            "signale les traductions qui ne sont pas encore vérifiées."
        )

    about_terms = {
        "kwan",
        "plateforme",
        "site",
        "fonctionnement",
        "fonctionne",
        "fonctionnalite",
        "fonctionnalites",
    }
    if _contains_any(normalized, about_terms):
        return (
            "Je suis KWAN IA, « l'intelligence de nos langues » : une plateforme dédiée à "
            "l'apprentissage et à la préservation des langues ivoiriennes. Elle propose un "
            "catalogue de langues, des leçons, des quiz, un lexique et un assistant "
            "conversationnel appuyé sur le corpus publié."
        )

    return None

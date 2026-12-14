from abc import ABC, abstractmethod
from typing import List, Optional
import httpx

from app.config import get_settings


class BaseLLMService(ABC):
    @abstractmethod
    def generate_grounded_reply(
        self,
        user_query: str,
        language_name: str,
        variety_name: Optional[str],
        cultural_notes: Optional[str],
        vocab_matches: List[dict],
        grammar_matches: List[object],
        is_translation_request: bool,
        language_slug: str = "tagbana",
    ) -> str:
        """Génère une réponse conversationnelle ancrée uniquement sur le corpus vérifié."""


def _detect_translation_intent(text: str) -> bool:
    low = text.lower()
    triggers = [
        "comment dit-on",
        "comment on dit",
        "traduis",
        "traduire",
        "traduction",
        "en tagbana",
        "en dioula",
        "en djimini",
        "en djamala",
        "en mangoro",
        "en baoulé",
        "en baoule",
        "en bété",
        "en bete",
        "signifie",
        "veut dire",
    ]
    return any(t in low for t in triggers)


def _detect_french_greeting(text: str) -> bool:
    low = text.lower().strip()
    greetings = [
        "bonjour",
        "salut",
        "bonsoir",
        "coucou",
        "hello",
        "comment ça va",
        "comment vas-tu",
        "parle-moi",
    ]
    return any(g in low for g in greetings)


LANGUAGE_CONVERSATIONAL_OPENERS = {
    "tagbana": "Fo gnin nän ! (Bonjour en Tagbana) ·",
    "dioula": "I ni ce ! (Salutations en Dioula) ·",
    "djimini": "N'ba ! (Salutation traditionnelle Sénoufo/Djimini) ·",
    "mangoro": "I ni ce ! (Espace Mandé-Nord / Mangoro) ·",
    "djamala": "N'ba ! (Espace Sénoufo / Djamala) ·",
    "baoule": "Agnia ô ! Akwaba ! (Bonjour et bienvenue en Baoulé) ·",
    "bete": "Akwaba / Bhété ! (Patrimoine linguistique Bété) ·",
}


def _match_platform_knowledge(query: str, language_name: str, variety_name: Optional[str]) -> Optional[str]:
    """Base de connaissances inspirée du contenu de la plateforme KWAN IA."""
    q = query.lower()
    scope = f"{language_name} ({variety_name})" if variety_name else language_name

    if any(k in q for k in ["c'est quoi kwan", "qu'est-ce que kwan", "qui es-tu", "présente-toi", "qui a créé kwan"]):
        return (
            "Je suis KWAN IA — « l'intelligence de nos langues ». Je suis une intelligence artificielle "
            "africaine dédiée à l'apprentissage, la compréhension, la transmission et la préservation des langues "
            "parlées en Côte d'Ivoire (avec une priorité sur le Tagbana du Hambol, ainsi que le Baoulé, le Dioula, "
            "le Djimini, le Djamala, le Mangoro et le Bété)."
        )

    if any(k in q for k in ["mission", "objectif", "pourquoi kwan", "préserver", "patrimoine"]):
        return (
            "La mission de KWAN IA est claire : préserver nos langues et transmettre notre héritage aux générations futures. "
            "Chaque langue est documentée avec ses variétés dialectales, ses sources académiques et la validation de "
            "locuteurs natifs, sans jamais inventer de traduction."
        )

    if any(k in q for k in ["comment ça marche", "comment apprendre", "fonctionne", "niveaux", "quiz", "leçons"]):
        return (
            f"Sur KWAN IA, l'apprentissage suit 3 étapes simples : 1) Choisissez votre langue (ici {scope}), "
            "2) Parlez avec moi via la sphère ou le module vocal, 3) Progressez dans l'Espace Apprentissage à travers "
            "3 niveaux (Débutant, Intermédiaire, Avancé) avec écoute, répétition vocale, quiz et révision des mots appris."
        )

    if any(k in q for k in ["quelles langues", "combien de langues", "langues disponibles", "langues ivoiriennes"]):
        return (
            "KWAN IA intègre actuellement 7 langues parlées en Côte d'Ivoire : le Tagbana (première langue prioritaire "
            "du Hambol avec les variétés Katiola, Fronan, Niakara, Timbé et Tafiré), le Djimini, le Djamala, le Mangoro, "
            "le Dioula, le Baoulé et le Bété. D'autres langues peuvent être ajoutées à tout moment depuis l'Espace Administrateur."
        )

    if any(k in q for k in ["variétés", "dialectes", "katiola", "fronan", "niakara", "timbé", "tafiré"]):
        return (
            "En Tagbana (région du Hambol), KWAN IA respecte et isole chaque variété sans jamais les mélanger : "
            "Katiola (Katiolo), Fronan (Fohobélé / Fròʔò), Niakara (Tapkinlin / Tàkpér), Timbé (Tchédanlan) et Tafiré (Trafi)."
        )

    if any(k in q for k in ["merci", "bravo", "super", "génial", "d'accord", "ok"]):
        return (
            f"Avec grand plaisir ! Continuons notre échange en {scope}. "
            "Vous pouvez me demander une expression, une règle de grammaire ou un repère culturel à tout moment."
        )

    return None


class GroundedDeterministicLLMService(BaseLLMService):
    """
    Assistant linguistique conversationnel naturel (Français <-> Langue ivoirienne sélectionnée) :
    - Comprend les requêtes en français, les questions sur la plateforme KWAN IA et les salutations/mots attestés.
    - Répond de manière chaleureuse et naturelle avec les formules vérifiées du corpus.
    - N'invente jamais de traduction non attestée.
    """

    def generate_grounded_reply(
        self,
        user_query: str,
        language_name: str,
        variety_name: Optional[str],
        cultural_notes: Optional[str],
        vocab_matches: List[dict],
        grammar_matches: List[object],
        is_translation_request: bool,
        language_slug: str = "tagbana",
    ) -> str:
        scope_label = f"{language_name} ({variety_name})" if variety_name else language_name
        q_low = user_query.lower()

        # Salutations natives reconnues directement
        if "fo gnin" in q_low or "fo tchangue" in q_low or "fo pligu" in q_low:
            return (
                f"Mbah a yéléman yah ! (Réponse traditionnelle masculine · féminine : « M’bafooo à yéléman ya »).\n\n"
                f"Vous venez de saluer en {scope_label} avec une formule authentique. "
                f"Demandez-moi une autre expression (ex. « maison », « nous », « premier garçon ») ou exercez votre prononciation !"
            )

        if "i ni ce" in q_low or "i ni sogoma" in q_low or "i ni tile" in q_low or "i ni wula" in q_low:
            return (
                "Nba ! Hɛɛrɛ dorso. I ka kɛnɛ ?\n\n"
                "En Dioula, on répond « Nba » ou « Hɛɛrɛ » (la paix) puis on demande « I ka kɛnɛ ? » (Comment vas-tu ?). "
                "Souhaitez-vous apprendre d'autres expressions dioula ?"
            )

        if "i ka k" in q_low or "kɛnɛ" in q_low:
            return (
                "Hɛɛrɛ dorso ! Tɔrɔ tɛ. (Je vais bien, il n'y a pas de souci).\n\n"
                "Et vous ? Vous pouvez continuer l'échange avec « Abaraka » (Merci) ou « K'an bɛn » (À bientôt)."
            )

        if "abaraka" in q_low:
            return "Ntɛ ! (Pas de souci / Je vous en prie en Dioula). Continuons votre apprentissage !"

        if "agnia" in q_low:
            return (
                "Agnia ô ! (Bonjour le matin en Baoulé). "
                "Vous pouvez aussi dire « Ahouè ? » l'après-midi, « Anouan ? » le soir, ou « Mô » pour remercier et féliciter !"
            )

        if "akwaba" in q_low:
            return "Akwaba ! (Bienvenue en Baoulé et à travers la Côte d'Ivoire). Quelle expression souhaitez-vous apprendre ?"

        if "ahouè" in q_low or "ahoue" in q_low:
            return "Ahouè ô ! (Bon après-midi en Baoulé). Continuons notre échange !"

        if "anouan" in q_low:
            return "Anouan ô ! (Bonsoir / Bonne nuit en Baoulé)."

        # Questions générales sur la plateforme KWAN IA, sa mission, ses langues ou son fonctionnement
        if not is_translation_request:
            platform_answer = _match_platform_knowledge(user_query, language_name, variety_name)
            if platform_answer and not vocab_matches:
                return platform_answer

        # Aucune correspondance dans le corpus vérifié
        if not vocab_matches and not grammar_matches:
            if is_translation_request:
                return (
                    f"Je ne dispose pas encore d'une traduction vérifiée et validée pour cette demande en {scope_label}. "
                    f"Par principe d'intégrité linguistique, KWAN IA n'invente jamais de traduction non attestée. "
                    f"Vous pouvez consulter le lexique validé ou soumettre cette expression aux contributeurs natifs."
                )
            opener = LANGUAGE_CONVERSATIONAL_OPENERS.get(language_slug, "")
            return (
                f"{opener} Je vous écoute en {scope_label}. "
                f"{cultural_notes or 'Cette langue fait partie du patrimoine linguistique ivoirien documenté sur KWAN IA.'}\n\n"
                f"Vous pouvez me poser des questions sur KWAN IA, les salutations, le vocabulaire du quotidien ou la culture."
            ).strip()

        # Réponse conversationnelle ancrée sur les correspondances vérifiées
        lines = []
        if _detect_french_greeting(user_query) and language_slug in LANGUAGE_CONVERSATIONAL_OPENERS:
            lines.append(LANGUAGE_CONVERSATIONAL_OPENERS[language_slug])

        if vocab_matches:
            top = vocab_matches[0]
            entry = top["entry"]
            lines.append(
                f"En {scope_label}, l'expression vérifiée correspondante est « {entry.term_native} », "
                f"qui signifie « {entry.translation_fr} »."
            )
            if entry.literal_meaning_fr:
                lines.append(f"Sens littéral : {entry.literal_meaning_fr}.")
            if entry.phonetic_ipa:
                lines.append(f"Prononciation (API) : /{entry.phonetic_ipa}/.")
            if entry.usage_context:
                lines.append(f"Usage : {entry.usage_context}")
            if entry.cultural_note:
                lines.append(f"Repère culturel : {entry.cultural_note}")

            if len(vocab_matches) > 1:
                extras = [
                    f"• {m['entry'].term_native} → {m['entry'].translation_fr}"
                    for m in vocab_matches[1:4]
                ]
                lines.append("À découvrir également dans ce contexte :\n" + "\n".join(extras))

        if grammar_matches:
            rule = grammar_matches[0]
            lines.append(f"Repère grammatical ({rule.title}) : {rule.summary}")

        if cultural_notes and ("culture" in q_low or "histoire" in q_low or "région" in q_low):
            lines.append(f"Contexte culturel : {cultural_notes}")

        return "\n\n".join(lines)


class OpenAICompatibleLLMService(BaseLLMService):
    """Connecteur LLM externe contraint par RAG strict."""

    def __init__(self, api_key: str, base_url: str, model: str):
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")
        self.model = model

    def generate_grounded_reply(
        self,
        user_query: str,
        language_name: str,
        variety_name: Optional[str],
        cultural_notes: Optional[str],
        vocab_matches: List[dict],
        grammar_matches: List[object],
        is_translation_request: bool,
        language_slug: str = "tagbana",
    ) -> str:
        if not self.api_key:
            return GroundedDeterministicLLMService().generate_grounded_reply(
                user_query,
                language_name,
                variety_name,
                cultural_notes,
                vocab_matches,
                grammar_matches,
                is_translation_request,
                language_slug=language_slug,
            )

        context_lines = [
            f"- {m['entry'].term_native} = {m['entry'].translation_fr} (variété: {m['entry'].variety.name if m['entry'].variety else 'général'}; note: {m['entry'].cultural_note or 'aucune'})"
            for m in vocab_matches
        ]
        grammar_lines = [f"- {g.title}: {g.summary}" for g in grammar_matches]

        system_prompt = (
            "Tu es KWAN IA, assistant linguistique conversationnel dédié aux langues ivoiriennes. "
            "RÈGLE ABSOLUE : Tu ne dois JAMAIS inventer une traduction, un mot ou une phrase. "
            "Si la traduction demandée ne figure pas explicitement dans le CONTEXTE VÉRIFIÉ ci-dessous, "
            "dis clairement qu'elle n'est pas encore vérifiée dans le corpus.\n\n"
            f"Langue : {language_name} | Variété : {variety_name or 'Toutes'}\n"
            f"Contexte culturel : {cultural_notes or 'N/A'}\n"
            "Vocabulaire vérifié :\n" + ("\n".join(context_lines) or "Aucune entrée trouvée.") + "\n"
            "Grammaire vérifiée :\n" + ("\n".join(grammar_lines) or "Aucune règle associée.")
        )

        try:
            with httpx.Client(timeout=25.0) as client:
                resp = client.post(
                    f"{self.base_url}/chat/completions",
                    headers={"Authorization": f"Bearer {self.api_key}"},
                    json={
                        "model": self.model,
                        "temperature": 0.1,
                        "messages": [
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": user_query},
                        ],
                    },
                )
                resp.raise_for_status()
                return resp.json()["choices"][0]["message"]["content"]
        except Exception:
            return GroundedDeterministicLLMService().generate_grounded_reply(
                user_query,
                language_name,
                variety_name,
                cultural_notes,
                vocab_matches,
                grammar_matches,
                is_translation_request,
                language_slug=language_slug,
            )


def get_llm_service() -> BaseLLMService:
    settings = get_settings()
    if settings.LLM_PROVIDER == "openai_compatible" and settings.LLM_API_KEY:
        return OpenAICompatibleLLMService(
            api_key=settings.LLM_API_KEY,
            base_url=settings.LLM_BASE_URL,
            model=settings.LLM_MODEL,
        )
    return GroundedDeterministicLLMService()

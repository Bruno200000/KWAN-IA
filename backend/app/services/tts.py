from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Optional
import httpx

from app.config import get_settings


@dataclass
class TTSResult:
    status: str  # "native_corpus_audio" | "synthesized" | "unavailable_for_language"
    provider: str
    audio_url: Optional[str] = None
    message: Optional[str] = None


class BaseTTSService(ABC):
    """Interface indépendante de synthèse vocale (TTS) pour intégrer progressivement des voix neuronales ivoiriennes."""

    @abstractmethod
    def synthesize_or_lookup(
        self,
        text: str,
        language_slug: str,
        variety_slug: Optional[str] = None,
        tts_available: bool = False,
        matched_native_audio_url: Optional[str] = None,
    ) -> TTSResult:
        """Retourne un audio natif validé s'il existe, ou appelle un moteur TTS si disponible."""


class CorpusAwareTTSService(BaseTTSService):
    """
    Privilégie les enregistrements authentiques de locuteurs natifs stockés en base.
    Si aucun enregistrement natif ni modèle TTS validé n'existe pour la langue cible,
    le signale explicitement sans prétendre synthétiser du Tagbana authentique.
    """

    def synthesize_or_lookup(
        self,
        text: str,
        language_slug: str,
        variety_slug: Optional[str] = None,
        tts_available: bool = False,
        matched_native_audio_url: Optional[str] = None,
    ) -> TTSResult:
        if matched_native_audio_url:
            return TTSResult(
                status="native_corpus_audio",
                provider="corpus_native",
                audio_url=matched_native_audio_url,
                message="Extrait audio authentique issu du corpus documenté.",
            )
        if not tts_available:
            return TTSResult(
                status="unavailable_for_language",
                provider="corpus_native",
                audio_url=None,
                message=(
                    f"Synthèse vocale neuronale directe en {language_slug} en cours de constitution. "
                    "La lecture vocale guidée en français reste disponible."
                ),
            )
        return TTSResult(
            status="unavailable_for_language",
            provider="corpus_native",
            audio_url=None,
        )


class CustomHTTPTTSService(BaseTTSService):
    """Connecteur HTTP vers un moteur TTS spécialisé (VITS / XTTS / MMS-TTS)."""

    def __init__(self, endpoint_url: str):
        self.endpoint_url = endpoint_url.rstrip("/")

    def synthesize_or_lookup(
        self,
        text: str,
        language_slug: str,
        variety_slug: Optional[str] = None,
        tts_available: bool = False,
        matched_native_audio_url: Optional[str] = None,
    ) -> TTSResult:
        if matched_native_audio_url:
            return CorpusAwareTTSService().synthesize_or_lookup(
                text, language_slug, variety_slug, tts_available, matched_native_audio_url
            )
        if not self.endpoint_url or not tts_available:
            return CorpusAwareTTSService().synthesize_or_lookup(
                text, language_slug, variety_slug, tts_available, matched_native_audio_url
            )
        try:
            with httpx.Client(timeout=20.0) as client:
                resp = client.post(
                    f"{self.endpoint_url}/synthesize",
                    json={"text": text, "language": language_slug, "variety": variety_slug},
                )
                resp.raise_for_status()
                data = resp.json()
                return TTSResult(
                    status="synthesized",
                    provider="custom_http",
                    audio_url=data.get("audio_url"),
                )
        except Exception as exc:
            return TTSResult(
                status="provider_error",
                provider="custom_http",
                message=f"Moteur TTS indisponible : {exc}",
            )


def get_tts_service() -> BaseTTSService:
    settings = get_settings()
    if settings.TTS_PROVIDER == "custom_http" and settings.TTS_ENDPOINT_URL:
        return CustomHTTPTTSService(settings.TTS_ENDPOINT_URL)
    return CorpusAwareTTSService()

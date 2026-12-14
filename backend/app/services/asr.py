from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Optional
import httpx

from app.config import get_settings


@dataclass
class ASRResult:
    transcription: str
    status: str  # "transcribed" | "model_unavailable_for_language" | "empty_audio"
    provider: str
    supported_for_language: bool
    confidence: Optional[float] = None
    diagnostic_message: Optional[str] = None


class BaseASRService(ABC):
    """Interface indépendante de reconnaissance vocale (ASR) pour intégration progressive des modèles ivoiriens."""

    @abstractmethod
    def transcribe(
        self,
        audio_bytes: bytes,
        language_slug: str,
        variety_slug: Optional[str] = None,
        asr_available: bool = False,
        fallback_text: Optional[str] = None,
    ) -> ASRResult:
        """Transcrire un flux audio pour une langue et une variété cibles."""


class HonestModularASRService(BaseASRService):
    """
    Service ASR modulaire et transparent :
    - Ne prétend JAMAIS reconnaître le Tagbana (ou autre langue ivoirienne) sans modèle acoustique validé.
    - Enregistre l'audio pour constitution du corpus terrain, et oriente vers un modèle spécialisé dès qu'il est branché.
    """

    def transcribe(
        self,
        audio_bytes: bytes,
        language_slug: str,
        variety_slug: Optional[str] = None,
        asr_available: bool = False,
        fallback_text: Optional[str] = None,
    ) -> ASRResult:
        if not audio_bytes or len(audio_bytes) < 64:
            return ASRResult(
                transcription="",
                status="empty_audio",
                provider="honest_stub",
                supported_for_language=asr_available,
                diagnostic_message="Aucun signal audio exploitable n'a été capté.",
            )

        if fallback_text and fallback_text.strip():
            return ASRResult(
                transcription=fallback_text.strip(),
                status="assisted_text_input",
                provider="honest_stub",
                supported_for_language=asr_available,
                diagnostic_message=(
                    f"Audio archivé ({len(audio_bytes)} octets). Requête traitée à partir de votre saisie assistée "
                    f"en attendant le modèle ASR natif pour {language_slug}."
                ),
            )

        if not asr_available:
            return ASRResult(
                transcription="",
                status="model_unavailable_for_language",
                provider="honest_stub",
                supported_for_language=False,
                diagnostic_message=(
                    f"J'ai bien reçu et conservé votre voix pour enrichir notre apprentissage du {language_slug}. "
                    f"Je suis encore en train d'apprendre à comprendre directement cette langue à l'oral. "
                    f"En attendant, posez-moi votre question en français (à l'oral ou à l'écrit) ou demandez-moi "
                    f"une expression du quotidien !"
                ),
            )

        return ASRResult(
            transcription="",
            status="model_unavailable_for_language",
            provider="honest_stub",
            supported_for_language=True,
            diagnostic_message="Connectez un endpoint ASR HTTP ou Whisper fine-tuné pour activer la transcription.",
        )


class CustomHTTPASRService(BaseASRService):
    """Connecteur vers un microservice ASR externe spécialisé (Whisper fine-tuné / MMS / Wav2Vec2 ivoirien)."""

    def __init__(self, endpoint_url: str):
        self.endpoint_url = endpoint_url.rstrip("/")

    def transcribe(
        self,
        audio_bytes: bytes,
        language_slug: str,
        variety_slug: Optional[str] = None,
        asr_available: bool = False,
        fallback_text: Optional[str] = None,
    ) -> ASRResult:
        if not self.endpoint_url or not asr_available:
            return HonestModularASRService().transcribe(
                audio_bytes, language_slug, variety_slug, asr_available, fallback_text
            )
        try:
            with httpx.Client(timeout=30.0) as client:
                files = {"file": ("audio.webm", audio_bytes, "audio/webm")}
                data = {"language": language_slug, "variety": variety_slug or ""}
                resp = client.post(f"{self.endpoint_url}/transcribe", files=files, data=data)
                resp.raise_for_status()
                payload = resp.json()
                return ASRResult(
                    transcription=payload.get("text", ""),
                    status="transcribed",
                    provider="custom_http",
                    supported_for_language=True,
                    confidence=payload.get("confidence"),
                )
        except Exception as exc:
            return ASRResult(
                transcription=fallback_text or "",
                status="provider_error",
                provider="custom_http",
                supported_for_language=asr_available,
                diagnostic_message=f"Service ASR externe indisponible ({exc}).",
            )


def get_asr_service() -> BaseASRService:
    settings = get_settings()
    if settings.ASR_PROVIDER == "custom_http" and settings.ASR_ENDPOINT_URL:
        return CustomHTTPASRService(settings.ASR_ENDPOINT_URL)
    return HonestModularASRService()

from abc import ABC, abstractmethod
from pathlib import Path
import uuid
import httpx

from app.config import get_settings


class BaseStorageService(ABC):
    @abstractmethod
    def save_bytes(self, folder: str, filename: str, content: bytes, content_type: str) -> str:
        """Store bytes and return relative storage path."""

    @abstractmethod
    def get_public_url(self, storage_path: str) -> str:
        """Return URL usable by the frontend audio player."""

    @abstractmethod
    def read_bytes(self, storage_path: str) -> bytes:
        """Read raw bytes from local storage."""


class LocalStorageService(BaseStorageService):
    def __init__(self, base_dir: str):
        self.base_path = Path(base_dir).resolve()
        self.base_path.mkdir(parents=True, exist_ok=True)

    def save_bytes(self, folder: str, filename: str, content: bytes, content_type: str) -> str:
        safe_folder = folder.strip("/\\")
        target_dir = self.base_path / safe_folder
        target_dir.mkdir(parents=True, exist_ok=True)
        ext = Path(filename).suffix or ".webm"
        unique_name = f"{uuid.uuid4().hex}{ext}"
        full_path = target_dir / unique_name
        full_path.write_bytes(content)
        return f"{safe_folder}/{unique_name}"

    def get_public_url(self, storage_path: str) -> str:
        normalized = storage_path.lstrip("/")
        return f"/api/storage/{normalized}"

    def read_bytes(self, storage_path: str) -> bytes:
        full_path = (self.base_path / storage_path).resolve()
        if not str(full_path).startswith(str(self.base_path)) or not full_path.exists():
            raise FileNotFoundError(f"Fichier introuvable : {storage_path}")
        return full_path.read_bytes()


class SupabaseStorageService(BaseStorageService):
    """Interface vers Supabase Storage (S3/Object Storage) avec repli local si non configuré."""

    def __init__(self, url: str, service_key: str, bucket: str, fallback_dir: str):
        self.url = url.rstrip("/")
        self.service_key = service_key
        self.bucket = bucket
        self.local_fallback = LocalStorageService(fallback_dir)

    def save_bytes(self, folder: str, filename: str, content: bytes, content_type: str) -> str:
        if not self.url or not self.service_key:
            return self.local_fallback.save_bytes(folder, filename, content, content_type)
        ext = Path(filename).suffix or ".webm"
        object_path = f"{folder.strip('/')}/{uuid.uuid4().hex}{ext}"
        upload_url = f"{self.url}/storage/v1/object/{self.bucket}/{object_path}"
        headers = {
            "Authorization": f"Bearer {self.service_key}",
            "Content-Type": content_type,
        }
        with httpx.Client(timeout=20.0) as client:
            resp = client.post(upload_url, content=content, headers=headers)
            resp.raise_for_status()
        return object_path

    def get_public_url(self, storage_path: str) -> str:
        if not self.url or not self.service_key:
            return self.local_fallback.get_public_url(storage_path)
        return f"{self.url}/storage/v1/object/public/{self.bucket}/{storage_path.lstrip('/')}"

    def read_bytes(self, storage_path: str) -> bytes:
        return self.local_fallback.read_bytes(storage_path)


def get_storage_service() -> BaseStorageService:
    settings = get_settings()
    if settings.STORAGE_PROVIDER == "supabase" and settings.SUPABASE_URL and settings.SUPABASE_SERVICE_ROLE_KEY:
        return SupabaseStorageService(
            url=settings.SUPABASE_URL,
            service_key=settings.SUPABASE_SERVICE_ROLE_KEY,
            bucket=settings.SUPABASE_STORAGE_BUCKET,
            fallback_dir=settings.LOCAL_STORAGE_DIR,
        )
    return LocalStorageService(settings.LOCAL_STORAGE_DIR)

from datetime import datetime, timedelta, timezone
from hashlib import sha256
from threading import Lock
from time import monotonic
from typing import Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
from jose import JWTError, jwt
from passlib.context import CryptContext
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.models import User
from app.schemas import RegistrationOut, TokenOut, UserLoginIn, UserRegisterIn

router = APIRouter(prefix="/api/auth", tags=["Authentification"])
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
LOGIN_FAILURE_LIMIT = 5
LOGIN_FAILURE_WINDOW_SECONDS = 900
_login_failures: dict[str, list[float]] = {}
_login_failures_lock = Lock()


def _login_attempt_key(request: Request, email: str) -> str:
    client_ip = request.client.host if request.client else "unknown"
    email_hash = sha256(email.lower().strip().encode("utf-8")).hexdigest()
    return f"{client_ip}:{email_hash}"


def _check_login_attempts(key: str) -> None:
    now = monotonic()
    with _login_failures_lock:
        failures = [
            timestamp
            for timestamp in _login_failures.get(key, [])
            if now - timestamp < LOGIN_FAILURE_WINDOW_SECONDS
        ]
        if failures:
            _login_failures[key] = failures
        else:
            _login_failures.pop(key, None)
        if len(failures) >= LOGIN_FAILURE_LIMIT:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Trop de tentatives. Réessayez dans 15 minutes.",
                headers={"Retry-After": str(LOGIN_FAILURE_WINDOW_SECONDS)},
            )


def _record_login_failure(key: str) -> None:
    with _login_failures_lock:
        _login_failures.setdefault(key, []).append(monotonic())
        if len(_login_failures) > 5000:
            oldest_keys = sorted(
                _login_failures,
                key=lambda attempt_key: _login_failures[attempt_key][-1],
            )[:500]
            for oldest_key in oldest_keys:
                _login_failures.pop(oldest_key, None)


def _clear_login_failures(key: str) -> None:
    with _login_failures_lock:
        _login_failures.pop(key, None)


def create_access_token(user: User) -> str:
    settings = get_settings()
    expire = datetime.now(timezone.utc) + timedelta(minutes=settings.JWT_EXPIRE_MINUTES)
    payload = {
        "sub": user.id,
        "email": user.email,
        "role": user.role,
        "exp": expire,
    }
    return jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def get_optional_user(
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> Optional[User]:
    if not authorization or not authorization.startswith("Bearer "):
        return None
    token = authorization.split(" ", 1)[1].strip()
    settings = get_settings()
    try:
        payload = jwt.decode(token, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])
        user_id = payload.get("sub")
        if not user_id:
            return None
        return db.query(User).filter(User.id == user_id, User.is_active.is_(True)).first()
    except JWTError:
        return None


def require_admin(user: Optional[User] = Depends(get_optional_user)) -> User:
    if not user or user.role not in {"admin", "contributor"}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Accès réservé aux administrateurs ou contributeurs validés.",
        )
    return user


def require_administrator(user: Optional[User] = Depends(get_optional_user)) -> User:
    if not user or user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Action réservée aux administrateurs.",
        )
    return user


@router.post("/register", response_model=RegistrationOut)
def register(payload: UserRegisterIn, db: Session = Depends(get_db)):
    existing = db.query(User).filter(User.email == payload.email.lower().strip()).first()
    if existing:
        raise HTTPException(status_code=400, detail="Un compte existe déjà avec cet e-mail.")

    safe_role = "learner" if payload.role not in {"learner", "contributor"} else payload.role
    user = User(
        email=payload.email.lower().strip(),
        full_name=payload.full_name.strip(),
        password_hash=pwd_context.hash(payload.password),
        role=safe_role,
        is_active=safe_role == "learner",
        preferred_language_slug=payload.preferred_language_slug,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    user_data = {
        "id": user.id,
        "email": user.email,
        "full_name": user.full_name,
        "role": user.role,
        "preferred_language_slug": user.preferred_language_slug,
    }
    if safe_role == "contributor":
        return RegistrationOut(user=user_data, pending_approval=True)

    token = create_access_token(user)
    return RegistrationOut(
        access_token=token,
        user={
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "role": user.role,
            "preferred_language_slug": user.preferred_language_slug,
        },
    )


@router.post("/login", response_model=TokenOut)
def login(payload: UserLoginIn, request: Request, db: Session = Depends(get_db)):
    attempt_key = _login_attempt_key(request, payload.email)
    _check_login_attempts(attempt_key)
    user = db.query(User).filter(User.email == payload.email.lower().strip()).first()
    if not user or not pwd_context.verify(payload.password, user.password_hash):
        _record_login_failure(attempt_key)
        raise HTTPException(status_code=401, detail="Identifiants incorrects.")
    _clear_login_failures(attempt_key)
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Ce compte est en attente d'approbation ou a été désactivé.",
        )

    token = create_access_token(user)
    return TokenOut(
        access_token=token,
        user={
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "role": user.role,
            "preferred_language_slug": user.preferred_language_slug,
        },
    )


@router.get("/me")
def me(user: Optional[User] = Depends(get_optional_user)):
    if not user:
        return {"authenticated": False, "user": None}
    return {
        "authenticated": True,
        "user": {
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "role": user.role,
            "preferred_language_slug": user.preferred_language_slug,
        },
    }

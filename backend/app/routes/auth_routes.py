from __future__ import annotations

import base64
import hashlib
import hmac
import os
from datetime import datetime, timezone
from email.utils import parseaddr

from fastapi import APIRouter, Cookie, Depends, HTTPException, Response, status
from pydantic import BaseModel, EmailStr, Field
from pymongo.errors import DuplicateKeyError

from app.config import Settings, get_settings
from app.db import get_db
from app.session_store import create_session, delete_session, get_session

router = APIRouter(prefix="/api/auth", tags=["authentication"])
PBKDF2_ITERATIONS = 600_000


class Credentials(BaseModel):
    email: EmailStr
    password: str = Field(min_length=12, max_length=256)
    name: str | None = Field(default=None, max_length=80)


class LoginCredentials(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=256)


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${base64.b64encode(salt).decode()}${base64.b64encode(digest).decode()}"


def verify_password(password: str, encoded: str) -> bool:
    try:
        algorithm, iterations, salt, expected = encoded.split("$", 3)
        if algorithm != "pbkdf2_sha256":
            return False
        actual = hashlib.pbkdf2_hmac("sha256", password.encode(), base64.b64decode(salt), int(iterations))
        return hmac.compare_digest(actual, base64.b64decode(expected))
    except (ValueError, TypeError):
        return False


def public_user(user: dict) -> dict[str, str]:
    return {"id": str(user["_id"]), "email": user["email"], "name": user["name"]}


def set_session_cookie(response: Response, session_id: str, settings: Settings) -> None:
    response.set_cookie(
        key=settings.session_cookie_name,
        value=session_id,
        max_age=settings.session_expire_minutes * 60,
        httponly=True,
        secure=settings.secure_cookies,
        samesite="lax",
        path="/",
    )


async def current_user(session_id: str | None = Cookie(default=None, alias="profitpro_session")) -> dict[str, str]:
    user = await get_session(session_id)
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Sign in required")
    return user


@router.post("/register", status_code=status.HTTP_201_CREATED)
async def register(payload: Credentials, response: Response, settings: Settings = Depends(get_settings)) -> dict:
    email = payload.email.lower()
    name = (payload.name or parseaddr(email)[0] or email.split("@")[0]).strip()
    user = {"email": email, "name": name, "password_hash": hash_password(payload.password), "created_at": datetime.now(timezone.utc)}
    try:
        result = await get_db()["users"].insert_one(user)
    except DuplicateKeyError:
        raise HTTPException(status_code=409, detail="An account with that email already exists")
    user["_id"] = result.inserted_id
    safe_user = public_user(user)
    set_session_cookie(response, await create_session(safe_user), settings)
    return {"user": safe_user}


@router.post("/login")
async def login(payload: LoginCredentials, response: Response, settings: Settings = Depends(get_settings)) -> dict:
    user = await get_db()["users"].find_one({"email": payload.email.lower()})
    if not user or not verify_password(payload.password, user.get("password_hash", "")):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    safe_user = public_user(user)
    set_session_cookie(response, await create_session(safe_user), settings)
    return {"user": safe_user}


@router.get("/me")
async def me(user: dict[str, str] = Depends(current_user)) -> dict:
    return {"user": user}


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    response: Response,
    session_id: str | None = Cookie(default=None, alias="profitpro_session"),
    settings: Settings = Depends(get_settings),
) -> Response:
    # The cookie value is intentionally only used to remove the matching opaque Redis key.
    # Starlette exposes it from request dependency in callers of protected routes; deleting
    # the browser cookie still makes logout safe even if it has already expired.
    await delete_session(session_id)
    response.delete_cookie(settings.session_cookie_name, path="/")
    return response

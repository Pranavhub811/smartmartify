"""Redis-backed opaque sessions for authenticated browser users."""

from __future__ import annotations

import json
import logging
import secrets
from datetime import datetime, timedelta, timezone

from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.config import get_settings

_redis: Redis | None = None
_development_sessions: dict[str, tuple[datetime, dict[str, str]]] = {}
logger = logging.getLogger(__name__)


async def connect_redis() -> None:
    global _redis
    settings = get_settings()
    _redis = Redis.from_url(settings.redis_url, encoding="utf-8", decode_responses=True)
    try:
        await _redis.ping()
    except RedisError as exc:
        _redis = None
        if settings.env.lower() in {"development", "test"}:
            logger.warning("Redis is unavailable; using development-only in-memory sessions")
            return
        raise RuntimeError("Failed to connect to Redis session store") from exc


async def close_redis() -> None:
    global _redis
    if _redis is not None:
        await _redis.aclose()
        _redis = None


def _client() -> Redis:
    if _redis is None:
        raise RuntimeError("Redis session store is not initialized")
    return _redis


async def create_session(user: dict[str, str]) -> str:
    settings = get_settings()
    session_id = secrets.token_urlsafe(32)
    if _redis is None:
        _development_sessions[session_id] = (
            datetime.now(timezone.utc) + timedelta(minutes=settings.session_expire_minutes),
            user,
        )
        return session_id
    await _client().setex(
        f"session:{session_id}",
        settings.session_expire_minutes * 60,
        json.dumps(user),
    )
    return session_id


async def get_session(session_id: str | None) -> dict[str, str] | None:
    if not session_id:
        return None
    if _redis is None:
        stored = _development_sessions.get(session_id)
        if not stored or stored[0] <= datetime.now(timezone.utc):
            _development_sessions.pop(session_id, None)
            return None
        return stored[1]
    payload = await _client().get(f"session:{session_id}")
    return json.loads(payload) if payload else None


async def delete_session(session_id: str | None) -> None:
    if session_id:
        if _redis is None:
            _development_sessions.pop(session_id, None)
            return
        await _client().delete(f"session:{session_id}")

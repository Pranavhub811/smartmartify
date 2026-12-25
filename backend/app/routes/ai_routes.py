
from __future__ import annotations

import logging

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from app.config import get_settings
from app.services.ai_service import generate_ai_response
from app.services.ai_context_service import get_business_context


# =========================================
# ROUTER CONFIGURATION
# =========================================

router = APIRouter(
    prefix="/api/ai",
    tags=["AI Assistant"],
)

logger = logging.getLogger(__name__)


# =========================================
# REQUEST MODEL
# =========================================

class AIChatRequest(BaseModel):

    message: str = Field(
        min_length=1,
        max_length=4000,
    )


# =========================================
# RESPONSE MODEL
# =========================================

class AIChatResponse(BaseModel):

    answer: str


# =========================================
# AI STATUS ENDPOINT
# =========================================

@router.get("/status")
async def ai_status():

    settings = get_settings()

    return {
        "enabled": settings.gemini_enabled,
        "provider": "Google Gemini",
        "model": settings.gemini_model,
        "model_configured": bool(
            settings.gemini_model.strip()
        ),
    }


# =========================================
# MAIN AI CHAT ENDPOINT
# =========================================

@router.post("/chat", response_model=AIChatResponse)
async def ai_chat(
    payload: AIChatRequest,
    request: Request,
):

    # Restrict chatbot access to local development
    # until proper authentication is implemented.

    if (
        request.client is None
        or request.client.host not in (
            "127.0.0.1",
            "::1",
        )
    ):
        raise HTTPException(
            status_code=403,
            detail="AI assistant is restricted to local development.",
        )

    settings = get_settings()

    message = payload.message.strip()

    # Validate user message.

    if not message:
        raise HTTPException(
            status_code=400,
            detail="Message cannot be empty.",
        )

    # Check Gemini configuration.

    if not settings.gemini_enabled:
        raise HTTPException(
            status_code=503,
            detail="Gemini API key is not configured.",
        )

    if not settings.gemini_model.strip():
        raise HTTPException(
            status_code=503,
            detail="Gemini model is not configured.",
        )

    # =====================================
    # RETRIEVE BUSINESS CONTEXT
    # =====================================

    try:

        business_context = await get_business_context()

    except Exception as exc:

        logger.error(
            "Business context retrieval failed: %s",
            type(exc).__name__,
        )

        raise HTTPException(
            status_code=503,
            detail="Unable to retrieve business data.",
        ) from exc

    # =====================================
    # GENERATE AI RESPONSE
    # =====================================

    try:

        answer = await generate_ai_response(
            message=message,
            business_context=business_context,
        )

    except Exception as exc:

        logger.error(
            "Gemini request failed: %s",
            type(exc).__name__,
        )

        raise HTTPException(
            status_code=502,
            detail=(
                "Unable to generate an AI response. "
                "Check Gemini availability and API quota."
            ),
        ) from exc

    # =====================================
    # RETURN RESPONSE TO FRONTEND
    # =====================================

    return AIChatResponse(
        answer=answer,
    )

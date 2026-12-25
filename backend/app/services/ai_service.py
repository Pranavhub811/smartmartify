
from __future__ import annotations

from google import genai
from google.genai import types

from app.config import get_settings


SYSTEM_INSTRUCTION = """
You are SmartMartify AI, an intelligent retail
business analytics assistant.

Your responsibilities include:

1. Sales performance analysis.
2. Revenue and profit analysis.
3. Inventory management.
4. Product performance evaluation.
5. Low-stock and over-selling analysis.
6. Business growth recommendations.
7. Retail business decision support.

Provide clear, accurate and actionable responses.

Never invent sales figures, revenue, profit,
inventory quantities or other business data.

If business data is unavailable, clearly state
that the required information is unavailable.

Use structured explanations when appropriate.
"""


async def generate_ai_response(
    message: str,
    business_context: str = "",
) -> str:

    settings = get_settings()

    if not settings.gemini_enabled:
        raise RuntimeError(
            "Gemini API key is not configured."
        )

    if not settings.gemini_model.strip():
        raise RuntimeError(
            "Gemini model is not configured."
        )

    message = message.strip()

    if not message:
        raise ValueError(
            "Message cannot be empty."
        )

    prompt = f"""
    Business context:
    {business_context or "No business dataset provided."}

    User question:
    {message}
    """

    client = genai.Client(
        api_key=settings.gemini_api_key.get_secret_value(),
        http_options=types.HttpOptions(
            timeout=settings.gemini_timeout_seconds * 1000
        ),
    )

    async with client.aio as async_client:

        response = await async_client.models.generate_content(
            model=settings.gemini_model,
            contents=prompt,
            config=types.GenerateContentConfig(
                system_instruction=SYSTEM_INSTRUCTION,
                temperature=settings.gemini_temperature,
                max_output_tokens=settings.gemini_max_output_tokens,
            ),
        )

        answer = response.text

        if not answer or not answer.strip():
            raise RuntimeError(
                "Gemini returned an empty response."
            )

        return answer.strip()

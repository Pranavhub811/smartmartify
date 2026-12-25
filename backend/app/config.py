
from functools import lru_cache

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):

    # =========================================
    # ENVIRONMENT CONFIGURATION
    # =========================================

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # =========================================
    # APPLICATION CONFIGURATION
    # =========================================

    app_name: str = "ProfitPro / SmartMart AI"

    env: str = Field(
        default="development",
        alias="APP_ENV",
    )

    # =========================================
    # MONGODB CONFIGURATION
    # =========================================

    mongodb_uri: str = Field(
        ...,
        alias="MONGODB_URI",
    )

    db_name: str = Field(
        default="smartmart_ai",
        alias="DB_NAME",
    )

    # =========================================
    # JWT CONFIGURATION
    # =========================================

    jwt_secret: str = Field(
        default="change-me-in-production",
        alias="JWT_SECRET",
    )

    jwt_algorithm: str = "HS256"

    access_token_expire_minutes: int = 60 * 24

    # Server-side session configuration. Session identifiers are opaque random
    # values; Redis holds the identity and expiry, not the browser.
    redis_url: str = Field(default="redis://localhost:6379/0", alias="REDIS_URL")
    session_cookie_name: str = Field(default="profitpro_session", alias="SESSION_COOKIE_NAME")
    session_expire_minutes: int = Field(default=60 * 24, alias="SESSION_EXPIRE_MINUTES")

    @property
    def secure_cookies(self) -> bool:
        return self.env.lower() not in {"development", "test"}

    # =========================================
    # CORS CONFIGURATION
    # =========================================

    cors_origins: str = Field(
        default="http://localhost:8000,http://127.0.0.1:8000",
        alias="CORS_ORIGINS",
    )

    # =========================================
    # DATASET CONFIGURATION
    # =========================================

    max_upload_bytes: int = 10 * 1024 * 1024

    # =========================================
    # GOOGLE GEMINI AI CONFIGURATION
    # =========================================

    gemini_api_key: SecretStr = Field(
        default=SecretStr(""),
        alias="GEMINI_API_KEY",
    )

    gemini_model: str = Field(
        default="",
        alias="GEMINI_MODEL",
    )

    gemini_temperature: float = Field(
        default=0.3,
        ge=0.0,
        le=1.0,
        alias="GEMINI_TEMPERATURE",
    )

    gemini_max_output_tokens: int = Field(
        default=4096,
        gt=0,
        alias="GEMINI_MAX_OUTPUT_TOKENS",
    )

    gemini_timeout_seconds: int = Field(
        default=60,
        gt=0,
        alias="GEMINI_TIMEOUT_SECONDS",
    )

    # =========================================
    # COMPUTED PROPERTIES
    # =========================================

    @property
    def cors_origins_list(self) -> list[str]:
        return [
            origin.strip()
            for origin in self.cors_origins.split(",")
            if origin.strip()
        ]

    @property
    def gemini_enabled(self) -> bool:
        return bool(
            self.gemini_api_key.get_secret_value().strip()
        )


# =========================================
# CACHED APPLICATION SETTINGS
# =========================================

@lru_cache
def get_settings() -> Settings:
    return Settings()

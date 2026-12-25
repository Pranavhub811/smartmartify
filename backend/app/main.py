
from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
from fastapi.staticfiles import StaticFiles

from app.config import get_settings
from app.db import close_db, connect_db
from app.session_store import close_redis, connect_redis

from app.routes.alerts_settings_routes import router as alerts_settings_router
from app.routes.dataset_routes import router as dataset_router
from app.routes.product_routes import router as product_router
from app.routes.sales_inventory_report_routes import router as sir_router
from app.routes.auth_routes import router as auth_router

# NEW: AI Assistant Router
from app.routes.ai_routes import router as ai_router


@asynccontextmanager
async def lifespan(app: FastAPI):

    await connect_db()
    await connect_redis()

    try:
        yield

    finally:
        await close_redis()
        await close_db()


settings = get_settings()


app = FastAPI(
    title=settings.app_name,
    lifespan=lifespan,
)


# =========================================
# CORS CONFIGURATION
# =========================================

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(?::\d+)?$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# =========================================
# HEALTH CHECK
# =========================================

@app.get("/api/health")
async def health_check() -> dict[str, str]:

    return {
        "status": "ok",
        "app": settings.app_name,
    }


# =========================================
# REGISTER EXISTING ROUTERS
# =========================================

app.include_router(dataset_router)

app.include_router(product_router)

app.include_router(sir_router)

app.include_router(alerts_settings_router)
app.include_router(auth_router)


# =========================================
# REGISTER AI ASSISTANT ROUTER
# =========================================

app.include_router(ai_router)


# =========================================
# FRONTEND STATIC FILES
# =========================================

REPO_ROOT = Path(__file__).resolve().parents[2]

FRONTEND_DIR = REPO_ROOT / "frontend"


if FRONTEND_DIR.exists():

    app.mount(
        "/app",
        StaticFiles(
            directory=str(FRONTEND_DIR),
            html=True,
        ),
        name="frontend",
    )


# =========================================
# ROOT ENDPOINT
# =========================================

@app.get("/")
async def root():

    if (FRONTEND_DIR / "html" / "index.html").exists():

        return RedirectResponse(
            url="/app/html/index.html"
        )

    return {
        "message": (
            "ProfitPro / SmartMart AI API is running. "
            "Visit /docs for OpenAPI."
        )
    }

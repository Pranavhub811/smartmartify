from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Query
from pydantic import BaseModel, Field

from app.db import get_db

router = APIRouter(prefix="/api", tags=["alerts-settings"])


class SettingsUpdateRequest(BaseModel):
    storeName: str = ""
    ownerEmail: str = ""
    currency: str = "INR"
    fiscalMonth: str = "4"
    lowStockThreshold: float = Field(default=60.0, gt=0)
    overSellRatio: float = Field(default=125.0, ge=100)
    apiBaseUrl: str = ""
    emailAlerts: bool = True
    autoInsights: bool = True


@router.get("/alerts")
async def list_alerts(
    severity: str | None = Query(default=None),
) -> dict[str, Any]:
    db = get_db()
    query: dict[str, Any] = {}
    if severity and severity.lower() != "all":
        query["severity"] = severity.lower()

    alerts = await db["alerts"].find(query, {"_id": 0}).to_list(length=2000)
    unread = sum(1 for a in alerts if not a.get("read"))
    return {"alerts": alerts, "count": len(alerts), "unread": unread}


@router.post("/alerts/{alert_id}/read")
async def mark_alert_read(alert_id: str) -> dict[str, Any]:
    db = get_db()
    result = await db["alerts"].update_one({"id": alert_id}, {"$set": {"read": True}})
    return {"id": alert_id, "matched": result.matched_count > 0, "read": True}


@router.post("/alerts/read-all")
async def mark_all_alerts_read() -> dict[str, Any]:
    db = get_db()
    result = await db["alerts"].update_many({}, {"$set": {"read": True}})
    return {"modified": result.modified_count, "read": True}


@router.get("/settings")
async def get_workspace_settings() -> dict[str, Any]:
    db = get_db()
    doc = await db["settings"].find_one({"workspace_id": "default"}, {"_id": 0})
    if not doc:
        return {
            "workspace_id": "default",
            "storeName": "",
            "ownerEmail": "",
            "currency": "INR",
            "fiscalMonth": "4",
            "lowStockThreshold": 60.0,
            "overSellRatio": 125.0,
            "apiBaseUrl": "",
            "emailAlerts": True,
            "autoInsights": True,
        }
    return doc


@router.put("/settings")
async def update_workspace_settings(payload: SettingsUpdateRequest) -> dict[str, Any]:
    db = get_db()
    now = datetime.now(timezone.utc)
    doc = {
        "workspace_id": "default",
        "storeName": payload.storeName.strip(),
        "ownerEmail": payload.ownerEmail.strip(),
        "currency": payload.currency,
        "fiscalMonth": payload.fiscalMonth,
        "low_stock_threshold": float(payload.lowStockThreshold),
        "oversell_ratio_pct": float(payload.overSellRatio),
        "lowStockThreshold": float(payload.lowStockThreshold),
        "overSellRatio": float(payload.overSellRatio),
        "apiBaseUrl": payload.apiBaseUrl.strip(),
        "emailAlerts": payload.emailAlerts,
        "autoInsights": payload.autoInsights,
        "updated_at": now,
    }
    await db["settings"].update_one({"workspace_id": "default"}, {"$set": doc}, upsert=True)
    clean = {k: v for k, v in doc.items() if k != "updated_at"}
    return clean
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, File, HTTPException, UploadFile

from app.config import get_settings
from app.db import get_db
from app.services.analytics_service import build_analytics_payload
from app.services.dataset_parser import parse_uploaded_dataset

router = APIRouter(prefix="/api/datasets", tags=["datasets"])


async def _get_workspace_thresholds() -> tuple[float, float]:
    db = get_db()
    doc = await db["settings"].find_one({"workspace_id": "default"})
    if not doc:
        return 60.0, 125.0
    return (
        float(doc.get("low_stock_threshold", 60.0)),
        float(doc.get("oversell_ratio_pct", 125.0)),
    )


async def _persist_payload(payload: dict[str, Any], replace_existing: bool = True) -> None:
    db = get_db()
    now = datetime.now(timezone.utc)

    await db["datasets"].insert_one(
        {
            "filename": payload["filename"],
            "uploaded_at": now,
            "kpis": payload["kpis"],
            "insights": payload["insights"],
        }
    )

    if replace_existing:
        await db["products"].delete_many({})
        await db["sales"].delete_many({})
        await db["alerts"].delete_many({})

    if payload["products"]:
        await db["products"].insert_many(
            [{**p, "updated_at": now} for p in payload["products"]]
        )

    if payload["sales_records"]:
        await db["sales"].insert_many(
            [{**s, "uploaded_at": now} for s in payload["sales_records"]]
        )

    if payload["alerts"]:
        await db["alerts"].insert_many(
            [{**a, "created_at": now} for a in payload["alerts"]]
        )


@router.post("/upload")
async def upload_dataset(
    file: UploadFile = File(...),
    replace_existing: bool = True,
) -> dict[str, Any]:
    settings = get_settings()
    content = await file.read()

    if not content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(content) > settings.max_upload_bytes:
        raise HTTPException(status_code=413, detail="Uploaded file exceeds maximum allowed size.")

    try:
        records = parse_uploaded_dataset(file.filename or "dataset.csv", content)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    low_threshold, oversell_ratio = await _get_workspace_thresholds()
    payload = build_analytics_payload(
        records=records,
        filename=file.filename or "dataset.csv",
        low_stock_threshold=low_threshold,
        oversell_ratio_pct=oversell_ratio,
    )

    await _persist_payload(payload, replace_existing=replace_existing)

    return {
        "filename": payload["filename"],
        "periods": payload["periods"],
        "kpis": payload["kpis"],
        "series": payload["series"],
        "inventory": payload["inventory"],
        "alerts": payload["alerts_summary"],
        "products": payload["products"],
        "categories": payload["categories"],
        "insights": payload["insights"],
    }


@router.get("/latest")
async def get_latest_dataset() -> dict[str, Any]:
    db = get_db()
    latest = await db["datasets"].find_one({}, sort=[("uploaded_at", -1)])
    if not latest:
        return {"loaded": False, "kpis": None, "insights": []}

    products = await db["products"].find({}, {"_id": 0}).sort("revenue", -1).to_list(length=500)
    alerts = await db["alerts"].find({}, {"_id": 0}).to_list(length=500)

    over_sold = [p for p in products if p.get("status") == "Over-Sold"]
    low_stock = [p for p in products if p.get("status") == "Low Stock"]
    healthy = [p for p in products if p.get("status") == "On Track"]
    total_skus = max(len(products), 1)
    pct_healthy = round(len(healthy) / total_skus * 100)
    pct_low = round(len(low_stock) / total_skus * 100)
    pct_over = max(0, 100 - pct_healthy - pct_low)

    return {
        "loaded": True,
        "filename": latest.get("filename"),
        "periods": ["Uploaded Dataset"],
        "kpis": latest.get("kpis", {}),
        "series": {
            "labels": [p.get("name", "")[:14] for p in products[:8]],
            "qty": [p.get("qty", 0) for p in products[:8]],
            "profit": [p.get("profit", 0) for p in products[:8]],
        },
        "inventory": {
            "pctHealthy": pct_healthy,
            "pctLow": pct_low,
            "pctOver": pct_over,
        },
        "alerts": {
            "count": sum(1 for a in alerts if not a.get("read")),
            "overSell": over_sold[0] if over_sold else None,
            "lowStock": low_stock[0] if low_stock else None,
            "healthy": healthy[0] if healthy else None,
        },
        "products": products,
        "insights": latest.get("insights", []),
    }
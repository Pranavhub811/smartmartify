from __future__ import annotations

import csv
import io
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, File, HTTPException, Query, UploadFile
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.config import get_settings
from app.db import get_db
from app.services.dataset_parser import parse_uploaded_dataset

router = APIRouter(prefix="/api", tags=["sales-inventory-reports"])


class QuickRestockRequest(BaseModel):
    quantity_added: float = Field(..., gt=0)


@router.get("/sales")
async def list_sales(
    search: str | None = Query(default=None),
    limit: int = Query(default=500, ge=1, le=5000),
) -> dict[str, Any]:
    db = get_db()
    records = await db["sales"].find({}, {"_id": 0}).limit(limit).to_list(length=limit)

    if search:
        q = search.strip().lower()
        records = [
            r
            for r in records
            if q in str(r.get("orderId", "")).lower()
            or q in str(r.get("product", "")).lower()
            or q in str(r.get("channel", "")).lower()
        ]

    return {"records": records, "count": len(records)}


@router.post("/sales/upload")
async def upload_sales(file: UploadFile = File(...)) -> dict[str, Any]:
    settings = get_settings()
    content = await file.read()

    if not content:
        raise HTTPException(status_code=400, detail="Uploaded sales file is empty.")
    if len(content) > settings.max_upload_bytes:
        raise HTTPException(status_code=413, detail="Uploaded file exceeds maximum allowed size.")

    try:
        parsed = parse_uploaded_dataset(file.filename or "sales.csv", content)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    now = datetime.now(timezone.utc)
    records = [
        {
            "date": r.get("sale_date") or "—",
            "orderId": r.get("order_id") or f"ORD-{i + 1}",
            "product": r.get("name") or f"Item {i + 1}",
            "channel": r.get("channel") or "Direct",
            "qty": float(r.get("quantity_sold") or 0.0),
            "revenue": float(r.get("revenue") or 0.0),
            "profit": float(r.get("profit") or 0.0),
            "uploaded_at": now,
        }
        for i, r in enumerate(parsed)
    ]

    db = get_db()
    await db["sales"].delete_many({})
    if records:
        await db["sales"].insert_many(records)

    clean = [{k: v for k, v in r.items() if k != "uploaded_at"} for r in records]
    return {"filename": file.filename, "records": clean, "count": len(clean)}


@router.get("/inventory")
async def list_inventory(
    search: str | None = Query(default=None),
    stock: str | None = Query(default=None),
) -> dict[str, Any]:
    db = get_db()
    products = await db["products"].find({}, {"_id": 0}).sort("stock", 1).to_list(length=2000)

    items: list[dict[str, Any]] = []
    for p in products:
        sku = str(p.get("sku", ""))
        name = str(p.get("name", ""))
        location = str(p.get("location") or p.get("category") or "Main WH")
        on_hand = float(p.get("stock") or 0.0)
        reorder_level = float(p.get("reorderLevel") or 60.0)
        sold = float(p.get("sold") or p.get("qty") or 0.0)
        target = float(p.get("target") or 0.0)
        cost = float(p.get("cost") or 0.0)

        if target > 0 and (sold / target) >= 1.25:
            health_key, health_label = "oversold", "Over-Sold"
        elif on_hand <= reorder_level:
            health_key, health_label = "low", "Low Stock"
        else:
            health_key, health_label = "healthy", "Healthy"

        daily_velocity = max(sold / 30.0, 1.0)
        cover_days = max(0, round(on_hand / daily_velocity))

        items.append(
            {
                "sku": sku,
                "item": name,
                "location": location,
                "onHand": on_hand,
                "reorderLevel": reorder_level,
                "coverDays": cover_days,
                "unitCost": cost,
                "sold": sold,
                "target": target,
                "healthKey": health_key,
                "healthLabel": health_label,
            }
        )

    if stock and stock.lower() != "all":
        items = [it for it in items if it["healthKey"] == stock.lower()]

    if search:
        q = search.strip().lower()
        items = [
            it
            for it in items
            if q in it["sku"].lower() or q in it["item"].lower() or q in it["location"].lower()
        ]

    return {"items": items, "count": len(items)}


@router.post("/inventory/{sku}/restock")
async def restock_inventory_sku(sku: str, payload: QuickRestockRequest) -> dict[str, Any]:
    db = get_db()
    existing = await db["products"].find_one({"sku": sku})
    if not existing:
        raise HTTPException(status_code=404, detail=f"Inventory SKU '{sku}' not found.")

    new_stock = float(existing.get("stock") or 0.0) + float(payload.quantity_added)
    reorder_level = float(existing.get("reorderLevel") or 60.0)
    updates: dict[str, Any] = {"stock": new_stock, "updated_at": datetime.now(timezone.utc)}

    if existing.get("status") == "Low Stock" and new_stock > reorder_level:
        updates["status"] = "On Track"
        updates["severity"] = "healthy"

    await db["products"].update_one({"sku": sku}, {"$set": updates})
    return {"sku": sku, "onHand": new_stock, "status": updates.get("status", existing.get("status"))}


@router.get("/reports/profit")
async def profit_report() -> dict[str, Any]:
    db = get_db()
    products = await db["products"].find({}, {"_id": 0}).to_list(length=5000)
    latest_dataset = await db["datasets"].find_one({}, sort=[("uploaded_at", -1)])

    cat_map: dict[str, dict[str, float]] = defaultdict(
        lambda: {"units": 0.0, "revenue": 0.0, "profit": 0.0}
    )
    total_revenue = 0.0
    total_profit = 0.0

    for p in products:
        cat = str(p.get("category") or "General")
        units = float(p.get("qty") or p.get("sold") or 0.0)
        rev = float(p.get("revenue") or 0.0)
        prof = float(p.get("profit") or 0.0)
        total_revenue += rev
        total_profit += prof
        cat_map[cat]["units"] += units
        cat_map[cat]["revenue"] += rev
        cat_map[cat]["profit"] += prof

    categories = [
        {
            "category": cat,
            "units": v["units"],
            "revenue": v["revenue"],
            "profit": v["profit"],
            "marginPct": round(v["profit"] / v["revenue"] * 100, 1) if v["revenue"] > 0 else 0.0,
        }
        for cat, v in cat_map.items()
    ]
    categories.sort(key=lambda x: x["profit"], reverse=True)

    return {
        "filename": latest_dataset.get("filename") if latest_dataset else None,
        "revenue": total_revenue,
        "profit": total_profit,
        "marginPct": round(total_profit / total_revenue * 100, 1) if total_revenue > 0 else 0.0,
        "categories": categories,
        "insights": latest_dataset.get("insights", []) if latest_dataset else [],
    }


@router.get("/reports/profit/export.csv")
async def export_profit_report_csv() -> StreamingResponse:
    report = await profit_report()
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["category", "units_sold", "revenue", "profit", "margin_pct"])
    for c in report["categories"]:
        writer.writerow([c["category"], c["units"], c["revenue"], c["profit"], c["marginPct"]])

    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="profitpro-profit-report.csv"'},
    )
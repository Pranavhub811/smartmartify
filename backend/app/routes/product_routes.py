from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, File, HTTPException, Query, UploadFile
from pydantic import BaseModel, Field

from app.config import get_settings
from app.db import get_db
from app.services.dataset_parser import parse_uploaded_dataset

router = APIRouter(prefix="/api/products", tags=["products"])


class RestockRequest(BaseModel):
    quantity_added: float = Field(..., gt=0)


@router.get("")
async def list_products(
    search: str | None = Query(default=None),
    status: str | None = Query(default=None),
) -> dict[str, Any]:
    db = get_db()
    query: dict[str, Any] = {}

    if status and status.lower() != "all":
        mapping = {
            "healthy": "On Track",
            "low": "Low Stock",
            "oversold": "Over-Sold",
        }
        mapped = mapping.get(status.lower(), status)
        query["status"] = mapped

    products = await db["products"].find(query, {"_id": 0}).sort("revenue", -1).to_list(length=1000)

    if search:
        q = search.strip().lower()
        products = [
            p
            for p in products
            if q in str(p.get("sku", "")).lower()
            or q in str(p.get("name", "")).lower()
            or q in str(p.get("category", "")).lower()
        ]

    return {"products": products, "count": len(products)}


@router.post("/import")
async def import_products(file: UploadFile = File(...)) -> dict[str, Any]:
    settings = get_settings()
    content = await file.read()

    if not content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(content) > settings.max_upload_bytes:
        raise HTTPException(status_code=413, detail="Uploaded file exceeds maximum allowed size.")

    try:
        records = parse_uploaded_dataset(file.filename or "products.csv", content)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    db = get_db()
    now = datetime.now(timezone.utc)
    imported: list[dict[str, Any]] = []

    for r in records:
        sku = r["sku"]
        qty = float(r.get("quantity_sold") or 0.0)
        target = float(r.get("target") or max(qty, 100.0))
        stock = float(r.get("stock") or 0.0)
        reorder_level = float(r.get("reorder_level") or 60.0)

        ratio_pct = (qty / target * 100.0) if target > 0 else 0.0
        if ratio_pct >= 125.0:
            status = "Over-Sold"
            severity = "oversell"
        elif stock <= reorder_level:
            status = "Low Stock"
            severity = "low"
        else:
            status = "On Track"
            severity = "healthy"

        doc = {
            "sku": sku,
            "name": r["name"],
            "category": r["category"],
            "location": r["location"],
            "qty": qty,
            "sold": qty,
            "revenue": float(r.get("revenue") or 0.0),
            "profit": float(r.get("profit") or 0.0),
            "stock": stock,
            "cost": float(r.get("cost_price") or 0.0),
            "target": target,
            "reorderLevel": reorder_level,
            "status": status,
            "severity": severity,
            "updated_at": now,
        }

        await db["products"].update_one({"sku": sku}, {"$set": doc}, upsert=True)
        imported.append({k: v for k, v in doc.items() if k != "updated_at"})

    return {"products": imported, "count": len(imported)}


@router.post("/{sku}/restock")
async def restock_product(sku: str, payload: RestockRequest) -> dict[str, Any]:
    db = get_db()
    existing = await db["products"].find_one({"sku": sku})
    if not existing:
        raise HTTPException(status_code=404, detail=f"Product with SKU '{sku}' not found.")

    new_stock = float(existing.get("stock") or 0.0) + float(payload.quantity_added)
    reorder_level = float(existing.get("reorderLevel") or 60.0)

    update_fields: dict[str, Any] = {
        "stock": new_stock,
        "updated_at": datetime.now(timezone.utc),
    }

    if existing.get("status") == "Low Stock" and new_stock > reorder_level:
        update_fields["status"] = "On Track"
        update_fields["severity"] = "healthy"

    await db["products"].update_one({"sku": sku}, {"$set": update_fields})

    return {
        "sku": sku,
        "stock": new_stock,
        "status": update_fields.get("status", existing.get("status")),
    }
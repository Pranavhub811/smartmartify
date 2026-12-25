from __future__ import annotations

import io
import json
import re
from typing import Any

import pandas as pd


def _normalize_col(col: str) -> str:
    # Preserve word boundaries in human-friendly headers such as
    # "QuantitySold", "CostPrice", and "CurrentStock".
    with_word_boundaries = re.sub(r"(?<=[a-z0-9])(?=[A-Z])", "_", col.strip())
    return "".join(
        ch if ch.isalnum() or ch == "_" else "_"
        for ch in with_word_boundaries.lower()
    ).strip("_")


def _to_float(val: Any, default: float = 0.0) -> float:
    if val is None or (isinstance(val, float) and pd.isna(val)):
        return default
    if isinstance(val, (int, float)):
        return float(val)
    cleaned = str(val).replace("₹", "").replace("$", "").replace(",", "").strip()
    if not cleaned:
        return default
    try:
        return float(cleaned)
    except ValueError:
        return default


def parse_uploaded_dataset(filename: str, content: bytes) -> list[dict[str, Any]]:
    """Parse CSV, XLSX/XLS, or JSON bytes into normalized flat records."""
    lower = (filename or "").lower()

    if lower.endswith(".json"):
        payload = json.loads(content.decode("utf-8"))
        if isinstance(payload, dict):
            rows = payload.get("records") or payload.get("products") or payload.get("items") or []
        elif isinstance(payload, list):
            rows = payload
        else:
            raise ValueError("JSON dataset must be a list of records or an object containing records.")
        if not rows:
            raise ValueError("JSON dataset contains no rows.")
        df = pd.DataFrame(rows)
    elif lower.endswith((".xlsx", ".xls")):
        df = pd.read_excel(io.BytesIO(content))
    elif lower.endswith(".csv"):
        df = pd.read_csv(io.BytesIO(content))
    else:
        raise ValueError("Unsupported file type. Upload a .csv, .xlsx, .xls, or .json file.")

    if df.empty:
        raise ValueError("Uploaded dataset is empty.")

    df.columns = [_normalize_col(str(c)) for c in df.columns]

    records: list[dict[str, Any]] = []
    for idx, row in df.iterrows():
        name = str(
            row.get("product")
            or row.get("product_name")
            or row.get("item")
            or f"Item {idx + 1}"
        ).strip()
        sku = str(row.get("sku") or f"SKU-{idx + 1}").strip()
        category = str(row.get("category") or row.get("location") or "General").strip()
        channel = str(row.get("channel") or row.get("source") or category).strip()
        location = str(row.get("location") or row.get("warehouse") or category).strip()
        order_id = str(row.get("order_id") or row.get("order") or f"ORD-{idx + 1}").strip()
        sale_date = str(row.get("date") or row.get("order_date") or row.get("sale_date") or "").strip()

        qty = _to_float(row.get("quantity_sold") if "quantity_sold" in row else row.get("qty") or row.get("quantity"))
        revenue = _to_float(row.get("revenue") if "revenue" in row else row.get("total_revenue"))
        profit_raw = row.get("profit") if "profit" in row else row.get("total_profit")
        profit = _to_float(profit_raw, default=revenue * 0.25)
        stock = _to_float(
            row.get("stock")
            if "stock" in row
            else (row.get("current_stock") if "current_stock" in row else row.get("on_hand"))
        )
        cost_price = _to_float(row.get("cost_price") if "cost_price" in row else row.get("unit_cost"))
        target = _to_float(
            row.get("target") if "target" in row else row.get("expected_sales"),
            default=max(qty, 100.0),
        )
        reorder_level = _to_float(
            row.get("reorder_level") if "reorder_level" in row else row.get("low_stock_threshold"),
            default=60.0,
        )

        records.append(
            {
                "sku": sku,
                "name": name,
                "category": category,
                "channel": channel,
                "location": location,
                "order_id": order_id,
                "sale_date": sale_date,
                "quantity_sold": qty,
                "revenue": revenue,
                "profit": profit,
                "stock": stock,
                "cost_price": cost_price,
                "target": target,
                "reorder_level": reorder_level,
            }
        )

    return records

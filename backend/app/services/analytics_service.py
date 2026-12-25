from __future__ import annotations

from collections import defaultdict
from typing import Any


def build_analytics_payload(
    records: list[dict[str, Any]],
    filename: str = "uploaded_dataset",
    low_stock_threshold: float = 60.0,
    oversell_ratio_pct: float = 125.0,
) -> dict[str, Any]:
    """Aggregate normalized dataset records into dashboard, product, report, and alert payloads."""
    products_map: dict[str, dict[str, Any]] = {}
    sales_ledger: list[dict[str, Any]] = []
    inventory_ledger: list[dict[str, Any]] = []
    orders_set: set[str] = set()

    total_qty = 0.0
    total_revenue = 0.0
    total_profit = 0.0
    total_stock_value = 0.0

    for idx, r in enumerate(records):
        sku = str(r.get("sku") or f"SKU-{idx + 1}")
        name = str(r.get("name") or f"Item {idx + 1}")
        category = str(r.get("category") or "General")
        channel = str(r.get("channel") or category)
        location = str(r.get("location") or category)
        order_id = str(r.get("order_id") or f"ORD-{idx + 1}")
        sale_date = str(r.get("sale_date") or "")

        qty = float(r.get("quantity_sold") or 0.0)
        revenue = float(r.get("revenue") or 0.0)
        profit = float(r.get("profit") or 0.0)
        stock = float(r.get("stock") or 0.0)
        cost_price = float(r.get("cost_price") or 0.0)
        target = float(r.get("target") or max(qty, 100.0))
        reorder_level = float(r.get("reorder_level") or low_stock_threshold)

        orders_set.add(order_id)
        total_qty += qty
        total_revenue += revenue
        total_profit += profit
        total_stock_value += stock * cost_price

        sales_ledger.append(
            {
                "date": sale_date or "—",
                "orderId": order_id,
                "product": name,
                "channel": channel,
                "qty": qty,
                "revenue": revenue,
                "profit": profit,
            }
        )

        cur = products_map.get(sku)
        if cur is None:
            cur = {
                "sku": sku,
                "name": name,
                "category": category,
                "location": location,
                "qty": 0.0,
                "sold": 0.0,
                "revenue": 0.0,
                "profit": 0.0,
                "stock": stock,
                "cost": cost_price,
                "target": 0.0,
                "reorderLevel": reorder_level,
            }
            products_map[sku] = cur

        cur["qty"] += qty
        cur["sold"] += qty
        cur["revenue"] += revenue
        cur["profit"] += profit
        cur["target"] += target
        cur["stock"] = stock
        if cost_price > 0:
            cur["cost"] = cost_price

    products: list[dict[str, Any]] = []
    alerts: list[dict[str, Any]] = []

    for p in products_map.values():
        ratio_pct = (p["qty"] / p["target"] * 100.0) if p["target"] > 0 else 0.0
        if ratio_pct >= oversell_ratio_pct:
            status = "Over-Sold"
            severity = "oversell"
            message = f"Sold {int(p['qty']):,} units vs target {int(p['target']):,} ({ratio_pct:.0f}%)."
            read = False
        elif p["stock"] <= p["reorderLevel"]:
            status = "Low Stock"
            severity = "low"
            message = f"Only {int(p['stock']):,} units left. Restock recommended."
            read = False
        else:
            status = "On Track"
            severity = "healthy"
            message = f"Stock healthy at {int(p['stock']):,} units."
            read = True

        product_doc = {**p, "status": status, "severity": severity}
        products.append(product_doc)

        daily_velocity = max(p["qty"] / 30.0, 1.0)
        cover_days = max(0, round(p["stock"] / daily_velocity))
        inventory_ledger.append(
            {
                "sku": p["sku"],
                "item": p["name"],
                "location": p["location"],
                "onHand": p["stock"],
                "reorderLevel": p["reorderLevel"],
                "coverDays": cover_days,
                "unitCost": p["cost"],
                "sold": p["sold"],
                "target": p["target"],
                "healthKey": severity,
                "healthLabel": status,
            }
        )

        alerts.append(
            {
                "id": f"{severity}-{p['sku']}",
                "sku": p["sku"],
                "severity": severity,
                "badge": status,
                "title": f"{p['name']} ({p['sku']})",
                "message": message,
                "read": read,
            }
        )

    products.sort(key=lambda x: x["revenue"], reverse=True)

    over_sold = [p for p in products if p["status"] == "Over-Sold"]
    low_stock = [p for p in products if p["status"] == "Low Stock"]
    healthy = [p for p in products if p["status"] == "On Track"]

    total_skus = max(len(products), 1)
    pct_healthy = round(len(healthy) / total_skus * 100)
    pct_low = round(len(low_stock) / total_skus * 100)
    pct_over = max(0, 100 - pct_healthy - pct_low)

    cat_totals: dict[str, dict[str, float]] = defaultdict(
        lambda: {"units": 0.0, "revenue": 0.0, "profit": 0.0}
    )
    for p in products:
        c = cat_totals[p["category"]]
        c["units"] += p["qty"]
        c["revenue"] += p["revenue"]
        c["profit"] += p["profit"]

    categories = [
        {
            "category": cat,
            "units": vals["units"],
            "revenue": vals["revenue"],
            "profit": vals["profit"],
            "marginPct": round(vals["profit"] / vals["revenue"] * 100, 1) if vals["revenue"] > 0 else 0.0,
        }
        for cat, vals in cat_totals.items()
    ]
    categories.sort(key=lambda x: x["profit"], reverse=True)

    top_prod = products[0] if products else None
    top_share = round(top_prod["profit"] / total_profit * 100) if (top_prod and total_profit > 0) else 0
    margin_pct = round(total_profit / total_revenue * 100, 1) if total_revenue > 0 else 0.0

    unread_alerts = sum(1 for a in alerts if not a["read"])

    return {
        "filename": filename,
        "periods": ["Uploaded Dataset"],
        "kpis": {
            "qtySold": total_qty,
            "profit": total_profit,
            "revenue": total_revenue,
            "orders": len(orders_set) or len(records),
            "stockValue": total_stock_value,
            "marginPct": margin_pct,
        },
        "series": {
            "labels": [p["name"][:14] for p in products[:8]],
            "qty": [p["qty"] for p in products[:8]],
            "profit": [p["profit"] for p in products[:8]],
        },
        "inventory": {
            "pctHealthy": pct_healthy,
            "pctLow": pct_low,
            "pctOver": pct_over,
        },
        "alerts_summary": {
            "count": unread_alerts,
            "overSell": over_sold[0] if over_sold else None,
            "lowStock": low_stock[0] if low_stock else None,
            "healthy": healthy[0] if healthy else None,
        },
        "products": products,
        "sales_records": sales_ledger,
        "inventory_items": inventory_ledger,
        "categories": categories,
        "alerts": alerts,
        "insights": [
            f"Processed {len(records):,} rows across {len(products):,} unique SKUs.",
            f"{top_prod['name']} leads profit contribution at {top_share}%."
            if top_prod
            else "No top product identified yet.",
            f"{len(low_stock)} SKU(s) are at or below the {int(low_stock_threshold)}-unit restock threshold."
            if low_stock
            else "All SKUs are above the low-stock threshold.",
        ],
    }
    
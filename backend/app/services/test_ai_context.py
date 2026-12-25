
import asyncio
import json

from app.db import connect_db, close_db
from app.services.ai_context_service import get_business_context


async def main():

    print("Connecting to MongoDB Atlas...")

    try:

        await connect_db()

        print("MongoDB connected successfully.")

        print("Retrieving business context...")

        context = await get_business_context()

        data = json.loads(context)

        print("\nAI context retrieved successfully.")

        print("\n========== DATASET STATUS ==========")

        print(
            "Dataset available:",
            data.get("dataset_available", False)
        )

        print("\n========== BUSINESS KPIs ==========")

        print(json.dumps(
            data.get("latest_upload_kpis", {}),
            indent=4
        ))

        print("\n========== PRODUCT METRICS ==========")

        print(json.dumps(
            data.get("current_product_metrics", {}),
            indent=4
        ))

        print("\n========== INVENTORY SUMMARY ==========")

        print(json.dumps(
            data.get("inventory_summary", {}),
            indent=4
        ))

        print("\n========== TOP PROFITABLE PRODUCTS ==========")

        print(json.dumps(
            data.get("top_profitable_products", []),
            indent=4
        ))

        print("\n========== TEST COMPLETED ==========")

    finally:

        await close_db()

        print("MongoDB connection closed.")


if __name__ == "__main__":

    asyncio.run(main())

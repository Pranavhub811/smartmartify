from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase
from pymongo.errors import PyMongoError

from app.config import get_settings

_client: AsyncIOMotorClient | None = None


async def connect_db() -> None:
    """Initialize Motor client, verify Atlas connectivity, and ensure indexes."""
    global _client
    settings = get_settings()

    _client = AsyncIOMotorClient(
        settings.mongodb_uri,
        serverSelectionTimeoutMS=5000,
    )

    try:
        await _client.admin.command("ping")
    except PyMongoError as exc:
        raise RuntimeError(f"Failed to connect to MongoDB: {exc}") from exc

    db = _client[settings.db_name]
    await db["users"].create_index("email", unique=True)
    await db["products"].create_index("sku", unique=True)
    await db["products"].create_index("category")
    await db["sales"].create_index([("sale_date", -1), ("sku", 1)])
    await db["alerts"].create_index([("read", 1), ("severity", 1)])
    await db["datasets"].create_index([("uploaded_at", -1)])
    await db["settings"].create_index("workspace_id", unique=True)


def get_db() -> AsyncIOMotorDatabase:
    if _client is None:
        raise RuntimeError("Database client is not initialized. Call connect_db() first.")
    settings = get_settings()
    return _client[settings.db_name]


async def close_db() -> None:
    global _client
    if _client is not None:
        _client.close()
        _client = None
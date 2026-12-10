from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from psycopg import AsyncConnection
from psycopg_pool import AsyncConnectionPool

from src.config.worker import get_chat_worker_settings


@asynccontextmanager
async def open_chat_run_pool() -> AsyncGenerator[
    AsyncConnectionPool[AsyncConnection], None
]:
    settings = get_chat_worker_settings()

    async with AsyncConnectionPool[AsyncConnection](
        conninfo=settings.database_url.get_secret_value(),
        min_size=1,
        max_size=1,
        open=False,
        kwargs={"application_name": "atlas-chat-worker", "connect_timeout": 5},
    ) as pool:
        await pool.wait(timeout=10)
        yield pool

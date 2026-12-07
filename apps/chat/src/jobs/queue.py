from dataclasses import dataclass
from uuid import UUID

from psycopg import AsyncConnection
from psycopg.rows import class_row
from psycopg_pool import AsyncConnectionPool


@dataclass(frozen=True, slots=True)
class ChatRunLease:
    chat_run_id: UUID
    merchant_id: UUID
    lease_token: UUID


async def claim_next_chat_run(
    pool: AsyncConnectionPool[AsyncConnection],
) -> ChatRunLease | None:
    async with pool.connection() as connection:
        async with connection.cursor(row_factory=class_row(ChatRunLease)) as cursor:
            await cursor.execute(
                "SELECT chat_run_id, merchant_id, lease_token "
                "FROM public.claim_next_chat_run()"
            )
            return await cursor.fetchone()
import httpx
from pydantic import SecretStr

from src.chat.contracts import ChatRequest
from src.chat.http import read_json
from src.jobs.queue import ChatRunLease


async def start_claimed_chat_run(
    client: httpx.AsyncClient,
    lease: ChatRunLease,
    *,
    service_secret: SecretStr,
) -> ChatRequest:
    async with client.stream(
        "POST",
        "internal/chat/runs/start",
        headers={"X-Internal-Secret": service_secret.get_secret_value()},
        json={
            "merchantId": str(lease.merchant_id),
            "chatRunId": str(lease.chat_run_id),
            "leaseToken": str(lease.lease_token),
        },
        follow_redirects=False,
    ) as response:
        response.raise_for_status()
        return ChatRequest.model_validate(await read_json(response))
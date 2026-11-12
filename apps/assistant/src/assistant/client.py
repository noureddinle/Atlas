from typing import Any

import httpx
from pydantic import BaseModel, ValidationError

from src.assistant.contracts import AssistantScope, Contract
from src.assistant.errors import AssistantAccessDenied, ToolFailure
from src.assistant.http import read_json


class _ToolEnvelope(Contract):
    name: str
    result: dict[str, Any]


class MerchantAPIClient:
    """Call the dedicated read-only interface using a request-scoped grant."""

    def __init__(self, *, client: httpx.AsyncClient) -> None:
        self._client = client

    async def call(
        self,
        *,
        scope: AssistantScope,
        name: str,
        arguments: BaseModel,
        result_type: type[BaseModel],
    ) -> BaseModel:
        try:
            async with self._client.stream(
                "POST",
                "internal/assistant/tools",
                headers={
                    "Authorization": f"Bearer {scope.tool_token.get_secret_value()}"
                },
                json={
                    "name": name,
                    "arguments": arguments.model_dump(exclude_none=True),
                },
            ) as response:
                if response.status_code in (401, 403):
                    raise AssistantAccessDenied()
                if response.status_code == 404:
                    raise ToolFailure("not_found")
                if response.status_code != 200:
                    raise ToolFailure("upstream_unavailable")
                data = await read_json(response)
        except httpx.HTTPError:
            raise ToolFailure("upstream_unavailable") from None

        try:
            envelope = _ToolEnvelope.model_validate(data)
            if envelope.name != name:
                raise ToolFailure("invalid_response")
            return result_type.model_validate(envelope.result)
        except ValidationError:
            raise ToolFailure("invalid_response") from None

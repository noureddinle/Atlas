import json
from typing import Any

import httpx

from src.assistant.errors import ToolFailure


async def read_json(response: httpx.Response, *, max_bytes: int = 262_144) -> Any:
    content = bytearray()
    async for chunk in response.aiter_bytes():
        content.extend(chunk)
        if len(content) > max_bytes:
            raise ToolFailure("response_too_large")
    try:
        return json.loads(content)
    except (ValueError, UnicodeError, RecursionError):
        raise ToolFailure("invalid_response") from None

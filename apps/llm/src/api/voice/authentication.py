import asyncio
from contextlib import suppress
from typing import Literal

from fastapi import WebSocket, WebSocketDisconnect, status
from pydantic import BaseModel, ConfigDict, Field, SecretStr, ValidationError

from src.config.voice import VoiceSettings
from src.voice.token import (
    InvalidVoiceToken,
    VoiceTokenClaims,
    VoiceTokenService,
)


_MAX_AUTH_MESSAGE_BYTES = 8192


class _AuthenticationMessage(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        strict=True,
        hide_input_in_errors=True,
    )

    type: Literal["authenticate"]
    token: SecretStr = Field(min_length=1, max_length=4096, repr=False)


async def _reject(
    websocket: WebSocket,
    *,
    timeout_seconds: int,
) -> None:
    with suppress(TimeoutError, WebSocketDisconnect):
        async with asyncio.timeout(timeout_seconds):
            await websocket.close(
                code=status.WS_1008_POLICY_VIOLATION,
                reason="Unauthorized",
            )


async def authenticate_voice_websocket(
    websocket: WebSocket,
    *,
    settings: VoiceSettings,
    tokens: VoiceTokenService,
) -> VoiceTokenClaims | None:
    """Check origin, accept the socket, and authenticate its first message."""
    origins = websocket.headers.getlist("origin")

    if len(origins) != 1 or origins[0] not in settings.allowed_origins:
        await _reject(
            websocket,
            timeout_seconds=settings.send_timeout_seconds,
        )
        return None

    try:
        async with asyncio.timeout(settings.auth_timeout_seconds):
            await websocket.accept()
            message = await websocket.receive()

            if message["type"] == "websocket.disconnect":
                return None

            text = message.get("text")

            if text is None or len(text.encode("utf-8")) > _MAX_AUTH_MESSAGE_BYTES:
                raise InvalidVoiceToken()

            request = _AuthenticationMessage.model_validate_json(text)
            token = request.token.get_secret_value()

            if not token.isascii():
                raise InvalidVoiceToken()

            return tokens.verify(token)
    except WebSocketDisconnect:
        return None
    except (TimeoutError, ValidationError, InvalidVoiceToken):
        await _reject(
            websocket,
            timeout_seconds=settings.send_timeout_seconds,
        )
        return None
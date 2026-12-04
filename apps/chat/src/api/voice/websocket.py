import asyncio
from contextlib import suppress
from typing import Annotated

from fastapi import APIRouter, Depends, WebSocket, WebSocketDisconnect, status
from pydantic import ValidationError
from starlette.websockets import WebSocketState

from src.api.voice.authentication import authenticate_voice_websocket
from src.config.voice import VoiceSettings
from src.voice.audio import MAX_CHUNK_BYTES
from src.voice.contracts import ErrorEvent, ServerEvent, parse_client_event
from src.voice.service import VoiceService
from src.voice.session import VoiceSession
from src.voice.token import VoiceTokenService


router = APIRouter(prefix="/voice", tags=["voice"])

_MAX_CONTROL_MESSAGE_BYTES = 4096


async def _get_voice_settings(websocket: WebSocket) -> VoiceSettings:
    return websocket.app.state.voice_settings


async def _get_voice_service(websocket: WebSocket) -> VoiceService:
    return websocket.app.state.voice_service

async def _get_voice_tokens(websocket: WebSocket) -> VoiceTokenService:
    return websocket.app.state.voice_tokens

@router.websocket("/stream")
async def voice_stream(
    websocket: WebSocket,
    settings: Annotated[VoiceSettings, Depends(_get_voice_settings)],
    service: Annotated[VoiceService, Depends(_get_voice_service)],
    tokens: Annotated[VoiceTokenService, Depends(_get_voice_tokens)],
) -> None:
    admission = await authenticate_voice_websocket(
        websocket,
        settings=settings,
        tokens=tokens,
    )

    if admission is None:
        return

    websocket.state.user_id = admission.scope.user_id
    websocket.state.merchant_id = admission.scope.merchant_id
    loop = asyncio.get_running_loop()
    last_activity = loop.time()
    send_failed = asyncio.Event()

    async def send_event(event: ServerEvent) -> None:
        nonlocal last_activity

        if send_failed.is_set():
            raise ConnectionError("Voice connection is closed.")

        try:
            async with asyncio.timeout(settings.send_timeout_seconds):
                await websocket.send_text(event.model_dump_json())
        except Exception:
            send_failed.set()
            raise

        last_activity = loop.time()

    session = VoiceSession(
        service=service,
        send_event=send_event,
        scope=admission.scope,
        locale=admission.locale,
    )
    receive_task = asyncio.create_task(websocket.receive())
    failure_task = asyncio.create_task(send_failed.wait())
    disconnected = False
    close_code = status.WS_1000_NORMAL_CLOSURE

    try:
        async with asyncio.timeout(settings.max_session_seconds):
            while True:
                remaining = settings.idle_timeout_seconds - (
                    loop.time() - last_activity
                )

                if remaining <= 0:
                    close_code = status.WS_1001_GOING_AWAY
                    break

                done, _ = await asyncio.wait(
                    {receive_task, failure_task},
                    timeout=remaining,
                    return_when=asyncio.FIRST_COMPLETED,
                )

                if failure_task in done:
                    close_code = status.WS_1011_INTERNAL_ERROR
                    break

                if receive_task not in done:
                    continue

                message = receive_task.result()

                if message["type"] == "websocket.disconnect":
                    disconnected = True
                    break

                last_activity = loop.time()
                receive_task = asyncio.create_task(websocket.receive())
                audio = message.get("bytes")

                if audio is not None:
                    if len(audio) > MAX_CHUNK_BYTES:
                        close_code = status.WS_1009_MESSAGE_TOO_BIG
                        break

                    await session.append_audio(audio)
                    continue

                text = message.get("text")

                if text is None:
                    await session.send(
                        ErrorEvent(
                            code="invalid_event",
                            message="Send a JSON control message or binary audio.",
                        )
                    )
                    continue

                if len(text.encode("utf-8")) > _MAX_CONTROL_MESSAGE_BYTES:
                    close_code = status.WS_1009_MESSAGE_TOO_BIG
                    break

                try:
                    event = parse_client_event(text)
                except ValidationError:
                    await session.send(
                        ErrorEvent(
                            code="invalid_event",
                            message="Invalid control message.",
                        )
                    )
                    continue

                await session.handle(event)
    except WebSocketDisconnect:
        disconnected = True
    except TimeoutError:
        close_code = status.WS_1001_GOING_AWAY
    except Exception:
        close_code = status.WS_1011_INTERNAL_ERROR
    finally:
        send_failed.set()
        receive_task.cancel()
        failure_task.cancel()
        await session.close()
        await asyncio.gather(
            receive_task,
            failure_task,
            return_exceptions=True,
        )

        if not disconnected and websocket.application_state == WebSocketState.CONNECTED:
            with suppress(TimeoutError, WebSocketDisconnect):
                async with asyncio.timeout(settings.send_timeout_seconds):
                    await websocket.close(code=close_code)

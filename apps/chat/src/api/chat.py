import logging
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, Request, Response
from fastapi.sse import EventSourceResponse, ServerSentEvent
from collections.abc import AsyncGenerator, AsyncIterable
from contextlib import aclosing
from pydantic import Field

from src.chat.contracts import (
    ChatResponse,
    ChatScope,
    ChatRequest,
    Contract,
    Locale,
)
from src.chat.engine import ChatEngine, ChatWorkload
from src.chat.errors import ChatAccessDenied, ChatUnavailable
from src.core.authentication import require_internal_secret
from src.voice.token import VoiceTokenService
from src.voice.grants import VoiceGrantStoreFull
from src.chat.contracts import (
    ChatEvent,
    ChatGenerationCompleteEvent,
    ChatGenerationDeltaData,
    ChatGenerationDeltaEvent,
    ChatGenerationErrorData,
    ChatGenerationErrorEvent,
    ChatGenerationEvent,
    ReplyComplete,
    ReplyDelta,
)
from src.core.logging import LogEvent

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/internal",
    tags=["chat"],
    dependencies=[Depends(require_internal_secret)],
)


class VoiceTokenRequest(Contract):
    scope: ChatScope
    locale: Locale = "en"


class VoiceTokenResponse(Contract):
    token: str = Field(min_length=1, max_length=4096, repr=False)
    expiresAt: str
    websocketUrl: str

def get_chat(request: Request) -> ChatEngine:
    return request.app.state.chat

async def get_generation_events(
    body: ChatRequest,
    response: Response,
    chat: Annotated[ChatEngine, Depends(get_chat)],
    workload: Annotated[
        ChatWorkload,
        Header(alias="X-Chat-Workload"),
    ] = "interactive",
) -> AsyncGenerator[AsyncGenerator[ChatEvent, None], None]:
    response.headers["Cache-Control"] = "no-store, no-transform"

    async with aclosing(
        chat.stream_turn(
            scope=body.scope,
            message=body.message,
            locale=body.locale,
            history=body.history,
            workload=workload,
        )
    ) as events:
        yield events


def _generation_sse(
    event: ChatGenerationEvent,
) -> ServerSentEvent:
    return ServerSentEvent(
        event=event.type,
        data=event,
    )


@router.post("/chat", response_model=ChatResponse)
async def chat(
    body: ChatRequest,
    response: Response,
    chat: Annotated[ChatEngine, Depends(get_chat)],
    workload: Annotated[
        ChatWorkload,
        Header(alias="X-Chat-Workload"),
    ] = "interactive",
) -> ChatResponse:
    response.headers["Cache-Control"] = "no-store"
    try:
        return await chat.respond(
            scope=body.scope,
            message=body.message,
            locale=body.locale,
            history=body.history,
            workload=workload,
        )
    except ChatAccessDenied:
        raise HTTPException(status_code=403) from None
    except ChatUnavailable:
        raise HTTPException(status_code=503) from None


@router.post("/chat/stream", response_class=EventSourceResponse)
async def stream_chat(
    events: Annotated[
        AsyncGenerator[ChatEvent, None],
        Depends(get_generation_events, scope="request"),
    ],
) -> AsyncIterable[ServerSentEvent]:
    error = ChatGenerationErrorData(
        code="chat_unavailable",
    )

    try:
        async for event in events:
            if isinstance(event, ReplyDelta):
                yield _generation_sse(
                    ChatGenerationDeltaEvent(
                        data=ChatGenerationDeltaData(
                            text=event.text,
                        ),
                    )
                )

            elif isinstance(event, ReplyComplete):
                yield _generation_sse(
                    ChatGenerationCompleteEvent(
                        data=event.response,
                    )
                )
                return

            else:
                raise ChatUnavailable

    except ChatAccessDenied:
        error = ChatGenerationErrorData(
            code="access_denied",
        )

    except ChatUnavailable:
        pass

    except Exception:
        logger.error(LogEvent.MODEL_REQUEST_FAILED)

    yield _generation_sse(
        ChatGenerationErrorEvent(data=error),
    )

@router.post("/voice-token", status_code=201, response_model=VoiceTokenResponse)
async def create_voice_token(
    body: VoiceTokenRequest,
    request: Request,
    response: Response,
) -> VoiceTokenResponse:
    settings = request.app.state.voice_settings
    tokens: VoiceTokenService = request.app.state.voice_tokens
    try:
        token, claims = tokens.issue(scope=body.scope, locale=body.locale)
    except VoiceGrantStoreFull:
        raise HTTPException(status_code=503) from None
    response.headers["Cache-Control"] = "no-store"
    return VoiceTokenResponse(
        token=token,
        expiresAt=datetime.fromtimestamp(claims.exp, UTC).isoformat(),
        websocketUrl=str(settings.websocket_url),
    )

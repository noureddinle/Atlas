import logging
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, Request, Response
from fastapi.sse import EventSourceResponse, ServerSentEvent
from collections.abc import AsyncGenerator, AsyncIterable
from contextlib import aclosing
from pydantic import Field

from src.assistant.contracts import (
    AssistantResponse,
    AssistantScope,
    ChatRequest,
    Contract,
    Locale,
)
from src.assistant.engine import AssistantEngine, AssistantWorkload
from src.assistant.errors import AssistantAccessDenied, AssistantUnavailable
from src.core.authentication import require_internal_secret
from src.voice.token import VoiceTokenService
from src.assistant.contracts import (
    AssistantEvent,
    AssistantGenerationCompleteEvent,
    AssistantGenerationDeltaData,
    AssistantGenerationDeltaEvent,
    AssistantGenerationErrorData,
    AssistantGenerationErrorEvent,
    AssistantGenerationEvent,
    ReplyComplete,
    ReplyDelta,
)
from src.core.logging import LogEvent

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/internal",
    tags=["assistant"],
    dependencies=[Depends(require_internal_secret)],
)


class VoiceTokenRequest(Contract):
    scope: AssistantScope
    locale: Locale = "en"


class VoiceTokenResponse(Contract):
    token: str = Field(min_length=1, max_length=4096, repr=False)
    expiresAt: str
    websocketUrl: str

def get_assistant(request: Request) -> AssistantEngine:
    return request.app.state.assistant

async def get_generation_events(
    body: ChatRequest,
    response: Response,
    assistant: Annotated[AssistantEngine, Depends(get_assistant)],
    workload: Annotated[
        AssistantWorkload,
        Header(alias="X-Assistant-Workload"),
    ] = "interactive",
) -> AsyncGenerator[AsyncGenerator[AssistantEvent, None], None]:
    response.headers["Cache-Control"] = "no-store, no-transform"

    async with aclosing(
        assistant.stream_turn(
            scope=body.scope,
            message=body.message,
            locale=body.locale,
            history=body.history,
            workload=workload,
        )
    ) as events:
        yield events


def _generation_sse(
    event: AssistantGenerationEvent,
) -> ServerSentEvent:
    return ServerSentEvent(
        event=event.type,
        data=event,
    )


@router.post("/chat", response_model=AssistantResponse)
async def chat(
    body: ChatRequest,
    response: Response,
    assistant: Annotated[AssistantEngine, Depends(get_assistant)],
    workload: Annotated[
        AssistantWorkload,
        Header(alias="X-Assistant-Workload"),
    ] = "interactive",
) -> AssistantResponse:
    response.headers["Cache-Control"] = "no-store"
    try:
        return await assistant.respond(
            scope=body.scope,
            message=body.message,
            locale=body.locale,
            history=body.history,
            workload=workload,
        )
    except AssistantAccessDenied:
        raise HTTPException(status_code=403) from None
    except AssistantUnavailable:
        raise HTTPException(status_code=503) from None


@router.post("/chat/stream", response_class=EventSourceResponse)
async def stream_chat(
    events: Annotated[
        AsyncGenerator[AssistantEvent, None],
        Depends(get_generation_events, scope="request"),
    ],
) -> AsyncIterable[ServerSentEvent]:
    error = AssistantGenerationErrorData(
        code="assistant_unavailable",
    )

    try:
        async for event in events:
            if isinstance(event, ReplyDelta):
                yield _generation_sse(
                    AssistantGenerationDeltaEvent(
                        data=AssistantGenerationDeltaData(
                            text=event.text,
                        ),
                    )
                )

            elif isinstance(event, ReplyComplete):
                yield _generation_sse(
                    AssistantGenerationCompleteEvent(
                        data=event.response,
                    )
                )
                return

            else:
                raise AssistantUnavailable

    except AssistantAccessDenied:
        error = AssistantGenerationErrorData(
            code="access_denied",
        )

    except AssistantUnavailable:
        pass

    except Exception:
        logger.error(LogEvent.MODEL_REQUEST_FAILED)

    yield _generation_sse(
        AssistantGenerationErrorEvent(data=error),
    )

@router.post("/voice-token", status_code=201, response_model=VoiceTokenResponse)
async def create_voice_token(
    body: VoiceTokenRequest,
    request: Request,
    response: Response,
) -> VoiceTokenResponse:
    settings = request.app.state.voice_settings
    tokens = VoiceTokenService(signing_key=settings.token_signing_key)
    token = tokens.issue(scope=body.scope, locale=body.locale)
    claims = tokens.verify(token)
    response.headers["Cache-Control"] = "no-store"
    return VoiceTokenResponse(
        token=token,
        expiresAt=datetime.fromtimestamp(claims.exp, UTC).isoformat(),
        websocketUrl=str(settings.websocket_url),
    )

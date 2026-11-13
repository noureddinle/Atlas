from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, Request, Response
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


router = APIRouter(
    prefix="/internal",
    tags=["assistant"],
    dependencies=[Depends(require_internal_secret)],
)


def get_assistant(request: Request) -> AssistantEngine:
    return request.app.state.assistant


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


class VoiceTokenRequest(Contract):
    scope: AssistantScope
    locale: Locale = "en"


class VoiceTokenResponse(Contract):
    token: str = Field(min_length=1, max_length=4096, repr=False)
    expiresAt: str
    websocketUrl: str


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

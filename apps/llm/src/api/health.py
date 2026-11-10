import asyncio

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse
from openai import AsyncOpenAI, OpenAIError
import httpx

from src.config.settings import Settings


router = APIRouter(tags=["health"])


async def _model_available(
    client: AsyncOpenAI,
    model: str,
) -> bool:
    try:
        async with asyncio.timeout(3.0):
            models = await client.with_options(
                timeout=3.0,
                max_retries=0,
            ).models.list()

            return any(item.id == model for item in models.data)
    except (OpenAIError, TimeoutError):
        return False


async def _api_available(client: httpx.AsyncClient) -> bool:
    try:
        async with asyncio.timeout(3.0):
            response = await client.get("health", timeout=3.0)
            return response.status_code == 200
    except (httpx.HTTPError, TimeoutError):
        return False


@router.get("/health")
async def health() -> JSONResponse:
    return JSONResponse(
        content={"status": "ok"},
        headers={"Cache-Control": "no-store"},
    )


@router.get("/ready")
async def ready(request: Request) -> JSONResponse:
    state = request.app.state
    settings: Settings = state.settings

    available = await asyncio.gather(
        _model_available(
            state.gemma_api,
            settings.vllm_model,
        ),
        _model_available(
            state.whisper_api,
            settings.whisper_model,
        ),
        _api_available(state.merchant_http),
    )

    if not all(available):
        raise HTTPException(status_code=503)

    return JSONResponse(
        content={"status": "ready"},
        headers={"Cache-Control": "no-store"},
    )

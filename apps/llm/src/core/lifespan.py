import logging
from collections.abc import AsyncIterator
from contextlib import AsyncExitStack, asynccontextmanager

from fastapi import FastAPI
from openai import AsyncOpenAI

from src.config.settings import get_settings
from src.config.voice import get_voice_settings
from src.core.logging import LogEvent, configure_logging
from src.inference.gemma.client import GemmaClient
from src.inference.whisper.client import WhisperClient
from src.voice.service import VoiceService


logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    configure_logging()

    settings = get_settings()
    voice_settings = get_voice_settings()

    async with AsyncExitStack() as stack:
        gemma_api = await stack.enter_async_context(
            AsyncOpenAI(
                base_url=str(settings.vllm_base_url),
                api_key=(
                    settings.vllm_api_key.get_secret_value()
                    if settings.vllm_api_key is not None
                    else "self-hosted"
                ),
                timeout=settings.model_timeout_seconds,
                max_retries=0,
            )
        )

        whisper_api = await stack.enter_async_context(
            AsyncOpenAI(
                base_url=str(settings.whisper_base_url),
                api_key=(
                    settings.whisper_api_key.get_secret_value()
                    if settings.whisper_api_key is not None
                    else "self-hosted"
                ),
                timeout=settings.whisper_timeout_seconds,
                max_retries=0,
            )
        )

        gemma = GemmaClient(
            client=gemma_api,
            model=settings.vllm_model,
            max_output_tokens=settings.model_max_output_tokens,
        )
        whisper = WhisperClient(
            client=whisper_api,
            model=settings.whisper_model,
        )

        app.state.settings = settings
        app.state.voice_settings = voice_settings
        app.state.gemma_api = gemma_api
        app.state.whisper_api = whisper_api
        app.state.gemma = gemma
        app.state.whisper = whisper
        app.state.voice_service = VoiceService(
            whisper=whisper,
            gemma=gemma,
        )

        logger.info(LogEvent.SERVICE_STARTED)

        try:
            yield
        finally:
            app.state.voice_service = None

    logger.info(LogEvent.SERVICE_STOPPED)
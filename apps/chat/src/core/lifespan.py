import logging
from collections.abc import AsyncGenerator
from contextlib import AsyncExitStack, asynccontextmanager

import httpx
from fastapi import FastAPI
from openai import AsyncOpenAI

from src.chat.client import MerchantAPIClient
from src.chat.engine import ChatEngine
from src.chat.search import PublicSearchClient
from src.chat.tavily import TavilyClient
from src.config.search import get_search_settings
from src.config.settings import get_settings
from src.config.voice import get_voice_settings
from src.core.logging import LogEvent, configure_logging
from src.inference.gemma.client import GemmaClient
from src.inference.whisper.client import WhisperClient
from src.voice.service import VoiceService
from src.voice.grants import VoiceGrantStore
from src.voice.token import VoiceTokenService


logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    configure_logging()
    settings = get_settings()
    voice_settings = get_voice_settings()
    search_settings = get_search_settings()
    try:
        async with AsyncExitStack() as stack:
            gemma_api = await stack.enter_async_context(
                AsyncOpenAI(
                    base_url=str(settings.vllm_base_url),
                    api_key=settings.vllm_api_key.get_secret_value()
                    if settings.vllm_api_key
                    else "self-hosted",
                    timeout=settings.model_timeout_seconds,
                    max_retries=0,
                    http_client=httpx.AsyncClient(
                        follow_redirects=False, trust_env=False
                    ),
                )
            )
            whisper_api = await stack.enter_async_context(
                AsyncOpenAI(
                    base_url=str(settings.whisper_base_url),
                    api_key=settings.whisper_api_key.get_secret_value()
                    if settings.whisper_api_key
                    else "self-hosted",
                    timeout=settings.whisper_timeout_seconds,
                    max_retries=0,
                    http_client=httpx.AsyncClient(
                        follow_redirects=False, trust_env=False
                    ),
                )
            )
            merchant_http = await stack.enter_async_context(
                httpx.AsyncClient(
                    base_url=str(settings.api_base_url).rstrip("/") + "/",
                    timeout=httpx.Timeout(settings.api_timeout_seconds, connect=3.0),
                    limits=httpx.Limits(
                        max_connections=30, max_keepalive_connections=10
                    ),
                    follow_redirects=False,
                    trust_env=False,
                )
            )
            search: PublicSearchClient | None = None
            tavily_api_key = search_settings.tavily_api_key

            if tavily_api_key is not None:
                search_http = await stack.enter_async_context(
                    httpx.AsyncClient(
                        timeout=httpx.Timeout(
                            search_settings.timeout_seconds,
                            connect=min(
                                3.0,
                                search_settings.timeout_seconds,
                            ),
                        ),
                        limits=httpx.Limits(
                            max_connections=10,
                            max_keepalive_connections=5,
                        ),
                        follow_redirects=False,
                        trust_env=False,
                    )
                )

                tavily = TavilyClient(
                    client=search_http,
                    api_key=tavily_api_key,
                    max_results=search_settings.max_results,
                    search_depth=search_settings.search_depth,
                )

                search = PublicSearchClient(tavily=tavily)

            gemma = GemmaClient(
                client=gemma_api,
                model=settings.vllm_model,
                max_output_tokens=settings.model_max_output_tokens,
            )
            whisper = WhisperClient(client=whisper_api, model=settings.whisper_model)
            chat = ChatEngine(
                gemma=gemma,
                api=MerchantAPIClient(client=merchant_http),
                search=search,
                max_tool_rounds=settings.max_tool_rounds,
                max_tool_calls=settings.max_tool_calls,
                turn_timeout_seconds=settings.turn_timeout_seconds,
                max_concurrent_turns=settings.max_concurrent_turns,
                max_background_turns=settings.max_background_turns,
                turn_admission_timeout_seconds=(
                    settings.turn_admission_timeout_seconds
                ),
            )
            app.state.settings = settings
            app.state.voice_settings = voice_settings
            app.state.gemma_api = gemma_api
            app.state.whisper_api = whisper_api
            app.state.merchant_http = merchant_http
            app.state.gemma = gemma
            app.state.whisper = whisper
            app.state.chat = chat
            app.state.voice_service = VoiceService(whisper=whisper, chat=chat)
            app.state.voice_tokens = VoiceTokenService(
                signing_key=voice_settings.token_signing_key,
                grants=VoiceGrantStore(),
            )
            logger.info(LogEvent.SERVICE_STARTED)
            yield
    finally:
        app.state.voice_service = None
        app.state.chat = None
        app.state.voice_tokens = None
        logger.info(LogEvent.SERVICE_STOPPED)

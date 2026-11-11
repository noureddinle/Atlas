import asyncio
import json
import logging
from collections.abc import AsyncGenerator, Sequence
from contextlib import aclosing
from typing import cast

from openai import OpenAIError
from openai.types.chat import ChatCompletionMessageParam

from src.assistant.client import MerchantAPIClient
from src.assistant.contracts import (
    AssistantEvent,
    AssistantResponse,
    AssistantScope,
    HistoryMessage,
    Locale,
    ReplyComplete,
    ReplyDelta,
)
from src.assistant.errors import AssistantUnavailable
from src.assistant.prompts import system_prompt
from src.assistant.search import PublicSearchClient
from src.assistant.tools import ToolSession, tool_definitions
from src.core.logging import LogEvent
from src.inference.gemma.client import GemmaClient


logger = logging.getLogger(__name__)


class AssistantEngine:
    def __init__(
        self,
        *,
        gemma: GemmaClient,
        api: MerchantAPIClient,
        search: PublicSearchClient | None,
        max_tool_rounds: int = 6,
        max_tool_calls: int = 8,
        turn_timeout_seconds: float = 120.0,
    ) -> None:
        self._gemma = gemma
        self._api = api
        self._search = search
        self._max_tool_rounds = max_tool_rounds
        self._max_tool_calls = max_tool_calls
        self._turn_timeout_seconds = turn_timeout_seconds

    async def respond(
        self,
        *,
        scope: AssistantScope,
        message: str,
        locale: Locale,
        history: Sequence[HistoryMessage] = (),
    ) -> AssistantResponse:
        async with aclosing(
            self.stream_turn(
                scope=scope, message=message, locale=locale, history=history
            )
        ) as events:
            async for event in events:
                if isinstance(event, ReplyComplete):
                    return event.response
        raise AssistantUnavailable()

    async def stream_turn(
        self,
        *,
        scope: AssistantScope,
        message: str,
        locale: Locale,
        history: Sequence[HistoryMessage] = (),
    ) -> AsyncGenerator[AssistantEvent, None]:
        if not 0 < len(message) <= 4000 or len(history) > 8:
            raise AssistantUnavailable()
        tools = tool_definitions(search_enabled=self._search is not None)
        session = ToolSession(
            api=self._api, search=self._search, scope=scope, locale=locale
        )
        messages: list[ChatCompletionMessageParam] = [
            {
                "role": "system",
                "content": system_prompt(locale=locale, mode=scope.mode),
            },
        ]
        messages.extend(
            cast(ChatCompletionMessageParam, item.model_dump()) for item in history
        )
        messages.append({"role": "user", "content": message})
        call_count = 0
        tool_characters = 0

        try:
            async with asyncio.timeout(self._turn_timeout_seconds):
                for _ in range(self._max_tool_rounds):
                    decision = await self._gemma.choose_tools(messages, tools)
                    calls = decision.tool_calls or []
                    if not calls:
                        break
                    messages.append(
                        cast(
                            ChatCompletionMessageParam,
                            decision.model_dump(
                                include={"role", "content", "tool_calls"},
                                exclude_none=True,
                            ),
                        )
                    )
                    call_ids: set[str] = set()
                    for call in calls:
                        if (
                            call.type != "function"
                            or not call.id
                            or call.id in call_ids
                        ):
                            raise AssistantUnavailable()
                        call_ids.add(call.id)
                        if call_count >= self._max_tool_calls:
                            result = {"error": "tool_budget_exhausted"}
                        else:
                            call_count += 1
                            result = await session.execute(
                                call.function.name, call.function.arguments
                            )
                        content = json.dumps(
                            result, ensure_ascii=False, separators=(",", ":")
                        )
                        tool_characters += len(content)
                        if tool_characters > 96_000:
                            raise AssistantUnavailable()
                        messages.append(
                            {
                                "role": "tool",
                                "tool_call_id": call.id,
                                "content": content,
                            }
                        )
                    if call_count >= self._max_tool_calls:
                        break

                metadata = {
                    "citations": [item.model_dump() for item in session.citations],
                    "actions": [item.model_dump() for item in session.actions],
                }
                messages[0] = {
                    "role": "system",
                    "content": system_prompt(locale=locale, mode=scope.mode, final=True)
                    + "\nFinal server-produced metadata:\n"
                    + json.dumps(metadata, ensure_ascii=False),
                }
                reply: list[str] = []
                length = 0
                async with aclosing(
                    self._gemma.stream_reply(messages, tools=tools)
                ) as stream:
                    async for text in stream:
                        length += len(text)
                        if length > 16_000:
                            raise AssistantUnavailable()
                        reply.append(text)
                        yield ReplyDelta(text=text)
                content = "".join(reply).strip()
                if not content:
                    raise AssistantUnavailable()
                yield ReplyComplete(
                    response=AssistantResponse(
                        reply=content,
                        citations=session.citations,
                        actions=session.actions,
                    )
                )
        except (OpenAIError, TimeoutError):
            logger.warning(LogEvent.MODEL_REQUEST_FAILED)
            raise AssistantUnavailable() from None

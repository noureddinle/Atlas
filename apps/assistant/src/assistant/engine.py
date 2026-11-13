import asyncio
import json
import logging
from collections.abc import AsyncGenerator, Sequence
from contextlib import aclosing, asynccontextmanager
from typing import Literal, cast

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
AssistantWorkload = Literal["interactive", "background"]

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
        max_concurrent_turns: int = 4,
        max_background_turns: int = 1,
        turn_admission_timeout_seconds: float = 5.0,
    ) -> None:
        if (
            not isinstance(max_concurrent_turns, int)
            or isinstance(max_concurrent_turns, bool)
            or not 1 <= max_concurrent_turns <= 32
        ):
            raise ValueError("max_concurrent_turns must be an integer from 1 to 32")

        if (
            not isinstance(max_background_turns, int)
            or isinstance(max_background_turns, bool)
            or not 0 <= max_background_turns < max_concurrent_turns
        ):
            raise ValueError(
                "max_background_turns must be an integer from 0 "
                "to max_concurrent_turns - 1"
            )

        if not 0 < turn_admission_timeout_seconds <= 10:
            raise ValueError("turn_admission_timeout_seconds must be between 0 and 10")

        self._gemma = gemma
        self._api = api
        self._search = search
        self._max_tool_rounds = max_tool_rounds
        self._max_tool_calls = max_tool_calls
        self._turn_timeout_seconds = turn_timeout_seconds
        self._turn_slots = asyncio.BoundedSemaphore(max_concurrent_turns)
        self._background_slots = (
            asyncio.BoundedSemaphore(max_background_turns)
            if max_background_turns > 0
            else None
        )
        self._turn_admission_timeout_seconds = turn_admission_timeout_seconds

    async def respond(
        self,
        *,
        scope: AssistantScope,
        message: str,
        locale: Locale,
        history: Sequence[HistoryMessage] = (),
        workload: AssistantWorkload = "interactive",
    ) -> AssistantResponse:
        async with aclosing(
            self.stream_turn(
                scope=scope,
                message=message,
                locale=locale,
                history=history,
                workload=workload,
            )
        ) as events:
            async for event in events:
                if isinstance(event, ReplyComplete):
                    return event.response
        raise AssistantUnavailable()

    @asynccontextmanager
    async def _turn_slot(
        self, *, workload: AssistantWorkload
    ) -> AsyncGenerator[None, None]:
        if workload not in ("interactive", "background"):
            raise ValueError("workload must be 'interactive' or 'background'")

        background_slots = self._background_slots
        background_acquired = False
        turn_acquired = False

        try:
            try:
                async with asyncio.timeout(self._turn_admission_timeout_seconds):
                    if workload == "background":
                        if background_slots is None:
                            raise AssistantUnavailable()
                        await background_slots.acquire()
                        background_acquired = True

                    await self._turn_slots.acquire()
                    turn_acquired = True
            except TimeoutError:
                raise AssistantUnavailable() from None

            yield
        finally:
            if turn_acquired:
                self._turn_slots.release()
            if background_acquired and background_slots is not None:
                background_slots.release()

    async def stream_turn(
        self,
        *,
        scope: AssistantScope,
        message: str,
        locale: Locale,
        history: Sequence[HistoryMessage] = (),
        workload: AssistantWorkload = "interactive",
    ) -> AsyncGenerator[AssistantEvent, None]:
        async with self._turn_slot(workload=workload):
            async with aclosing(
                self._generate_turn(
                    scope=scope,
                    message=message,
                    locale=locale,
                    history=history,
                )
            ) as events:
                async for event in events:
                    yield event

    async def _generate_turn(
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

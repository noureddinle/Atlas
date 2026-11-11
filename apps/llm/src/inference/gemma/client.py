from collections.abc import AsyncGenerator, Sequence

from openai import AsyncOpenAI
from openai.types.chat import (
    ChatCompletionMessage,
    ChatCompletionMessageParam,
    ChatCompletionToolParam,
)

from src.assistant.errors import AssistantUnavailable


class GemmaClient:
    """Use one shared vLLM client for tool planning and streamed answers."""

    def __init__(
        self, *, client: AsyncOpenAI, model: str, max_output_tokens: int = 1024
    ) -> None:
        self._client = client
        self._model = model
        self._max_output_tokens = max_output_tokens

    async def choose_tools(
        self,
        messages: Sequence[ChatCompletionMessageParam],
        tools: Sequence[ChatCompletionToolParam],
    ) -> ChatCompletionMessage:
        response = await self._client.chat.completions.create(
            model=self._model,
            messages=list(messages),
            tools=list(tools),
            tool_choice="auto",
            parallel_tool_calls=False,
            max_tokens=self._max_output_tokens,
            temperature=0.0,
            extra_body={"chat_template_kwargs": {"enable_thinking": False}},
        )
        if not response.choices or response.choices[0].finish_reason not in (
            "tool_calls",
            "stop",
        ):
            raise AssistantUnavailable()
        return response.choices[0].message

    async def stream_reply(
        self,
        messages: Sequence[ChatCompletionMessageParam],
        *,
        tools: Sequence[ChatCompletionToolParam],
    ) -> AsyncGenerator[str, None]:
        stream = await self._client.chat.completions.create(
            model=self._model,
            messages=list(messages),
            tools=list(tools),
            tool_choice="none",
            max_tokens=self._max_output_tokens,
            temperature=0.0,
            stream=True,
            extra_body={"chat_template_kwargs": {"enable_thinking": False}},
        )
        finished = False
        async with stream:
            async for chunk in stream:
                if not chunk.choices:
                    continue
                choice = chunk.choices[0]
                if choice.delta.tool_calls:
                    raise AssistantUnavailable()
                if choice.delta.content:
                    yield choice.delta.content
                if choice.finish_reason is not None:
                    if choice.finish_reason != "stop":
                        raise AssistantUnavailable()
                    finished = True
        if not finished:
            raise AssistantUnavailable()

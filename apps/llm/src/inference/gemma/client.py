from collections.abc import AsyncIterator, Sequence

from openai import AsyncOpenAI
from openai.types.chat import ChatCompletionMessageParam


class GemmaClient:
    """Stream Gemma replies through a shared vLLM API client."""

    def __init__(
        self,
        *,
        client: AsyncOpenAI,
        model: str,
        max_output_tokens: int = 1024,
    ) -> None:
        self._client = client
        self._model = model
        self._max_output_tokens = max_output_tokens

    async def stream_reply(
        self,
        messages: Sequence[ChatCompletionMessageParam],
    ) -> AsyncIterator[str]:
        if not messages:
            raise ValueError("At least one chat message is required.")

        stream = await self._client.chat.completions.create(
            model=self._model,
            messages=list(messages),
            max_tokens=self._max_output_tokens,
            stream=True,
        )

        async with stream:
            async for chunk in stream:
                if not chunk.choices:
                    continue

                content = chunk.choices[0].delta.content

                if content:
                    yield content
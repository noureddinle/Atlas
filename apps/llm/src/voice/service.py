from collections.abc import AsyncIterator, Sequence
from contextlib import aclosing

from openai import OpenAIError
from openai.types.chat import ChatCompletionMessageParam

from src.inference.gemma.client import GemmaClient
from src.inference.whisper.client import WhisperClient
from src.voice.contracts import (
    ErrorEvent,
    ReplyDeltaEvent,
    ReplyDoneEvent,
    ServerEvent,
    StartEvent,
    TranscriptEvent,
)


class VoiceService:
    """Transcribe a completed utterance and stream its chat reply."""

    def __init__(
        self,
        *,
        whisper: WhisperClient,
        gemma: GemmaClient,
    ) -> None:
        self._whisper = whisper
        self._gemma = gemma

    async def stream_turn(
        self,
        *,
        turn: StartEvent,
        audio_wav: bytes,
        history: Sequence[ChatCompletionMessageParam] = (),
    ) -> AsyncIterator[ServerEvent]:
        messages = list(history)

        try:
            transcript = await self._whisper.transcribe(
                audio_wav,
                language=turn.language,
            )
        except OpenAIError:
            yield ErrorEvent(
                turn_id=turn.turn_id,
                code="transcription_failed",
                message="Speech transcription failed.",
            )
            return

        if not transcript:
            yield ErrorEvent(
                turn_id=turn.turn_id,
                code="empty_transcript",
                message="No speech was recognized.",
            )
            return

        messages.append({"role": "user", "content": transcript})

        yield TranscriptEvent(
            turn_id=turn.turn_id,
            text=transcript,
        )

        received_text = False

        try:
            async with aclosing(self._gemma.stream_reply(messages)) as reply:
                async for text in reply:
                    received_text = received_text or bool(text.strip())
                    yield ReplyDeltaEvent(
                        turn_id=turn.turn_id,
                        text=text,
                    )
        except OpenAIError:
            yield ErrorEvent(
                turn_id=turn.turn_id,
                code="generation_failed",
                message="The chat reply could not be generated.",
            )
            return

        if not received_text:
            yield ErrorEvent(
                turn_id=turn.turn_id,
                code="generation_failed",
                message="The model returned an empty reply.",
            )
            return

        yield ReplyDoneEvent(turn_id=turn.turn_id)
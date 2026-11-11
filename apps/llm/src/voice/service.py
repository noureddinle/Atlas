from collections.abc import AsyncGenerator, Sequence
from contextlib import aclosing

from openai import OpenAIError

from src.assistant.contracts import (
    AssistantScope,
    HistoryMessage,
    Locale,
    ReplyComplete,
    ReplyDelta,
)
from src.assistant.engine import AssistantEngine
from src.assistant.errors import AssistantAccessDenied, AssistantUnavailable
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
    """Transcribe speech, then use the same engine as text chat."""

    def __init__(self, *, whisper: WhisperClient, assistant: AssistantEngine) -> None:
        self._whisper = whisper
        self._assistant = assistant

    async def stream_turn(
        self,
        *,
        scope: AssistantScope,
        locale: Locale,
        turn: StartEvent,
        audio_wav: bytes,
        history: Sequence[HistoryMessage] = (),
    ) -> AsyncGenerator[ServerEvent, None]:
        try:
            transcript = await self._whisper.transcribe(
                audio_wav, language=turn.language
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
        if len(transcript) > 4000:
            yield ErrorEvent(
                turn_id=turn.turn_id,
                code="invalid_audio",
                message="Please use a shorter voice message.",
            )
            return
        yield TranscriptEvent(turn_id=turn.turn_id, text=transcript)
        try:
            async with aclosing(
                self._assistant.stream_turn(
                    scope=scope,
                    locale=locale,
                    message=transcript,
                    history=history,
                )
            ) as events:
                async for event in events:
                    if isinstance(event, ReplyDelta):
                        yield ReplyDeltaEvent(turn_id=turn.turn_id, text=event.text)
                    elif isinstance(event, ReplyComplete):
                        yield ReplyDoneEvent(
                            turn_id=turn.turn_id, **event.response.model_dump()
                        )
        except AssistantAccessDenied:
            yield ErrorEvent(
                turn_id=turn.turn_id,
                code="generation_failed",
                message="Your assistant access has expired or is no longer permitted.",
            )
        except AssistantUnavailable:
            yield ErrorEvent(
                turn_id=turn.turn_id,
                code="generation_failed",
                message="The assistant is temporarily unavailable.",
            )

import asyncio
from collections.abc import Awaitable, Callable
from contextlib import aclosing

from src.assistant.contracts import AssistantScope, HistoryMessage, Locale

from src.voice.audio import AudioBuffer
from src.voice.contracts import (
    CancelEvent,
    CancelledEvent,
    ClientEvent,
    ErrorEvent,
    ReplyDoneEvent,
    ServerEvent,
    StartEvent,
    StartedEvent,
    TranscriptEvent,
)
from src.voice.service import VoiceService


MAX_HISTORY_TURNS = 4
MAX_HISTORY_CHARACTERS = 12_000

EventSender = Callable[[ServerEvent], Awaitable[None]]


class VoiceSession:
    """Own recording, generation, and chat history for one connection."""

    def __init__(
        self,
        *,
        service: VoiceService,
        send_event: EventSender,
        scope: AssistantScope,
        locale: Locale,
    ) -> None:
        self._service = service
        self._scope = scope
        self._locale = locale
        self._send_event = send_event
        self._send_lock = asyncio.Lock()
        self._audio = AudioBuffer()
        self._turn: StartEvent | None = None
        self._task: asyncio.Task[None] | None = None
        self._history: list[tuple[str, str]] = []
        self._closed = False

    async def send(self, event: ServerEvent) -> None:
        async with self._send_lock:
            await self._send_event(event)

    async def handle(self, event: ClientEvent) -> None:
        if self._closed:
            return

        if isinstance(event, StartEvent):
            if self._turn is not None:
                await self.send(
                    ErrorEvent(
                        turn_id=event.turn_id,
                        code="invalid_state",
                        message="Finish or cancel the active turn first.",
                    )
                )
                return

            if self._task is not None:
                await asyncio.gather(self._task, return_exceptions=True)
                self._task = None

            self._turn = event
            self._audio.clear()
            await self.send(StartedEvent(turn_id=event.turn_id))
            return

        turn = self._turn

        if turn is None or event.turn_id != turn.turn_id:
            await self.send(
                ErrorEvent(
                    turn_id=event.turn_id,
                    code="invalid_state",
                    message="No matching active turn.",
                )
            )
            return

        if isinstance(event, CancelEvent):
            await self._stop_turn()
            await self.send(CancelledEvent(turn_id=event.turn_id))
            return

        if self._task is not None:
            await self.send(
                ErrorEvent(
                    turn_id=event.turn_id,
                    code="invalid_state",
                    message="The active turn is already processing.",
                )
            )
            return

        try:
            audio_wav = self._audio.to_wav()
        except ValueError:
            self._turn = None
            self._audio.clear()
            await self.send(
                ErrorEvent(
                    turn_id=turn.turn_id,
                    code="invalid_audio",
                    message="The recording is empty.",
                )
            )
            return

        self._audio.clear()
        self._task = asyncio.create_task(
            self._run_turn(turn, audio_wav),
            name="voice-turn",
        )

    async def append_audio(self, chunk: bytes) -> None:
        if self._closed:
            return

        turn = self._turn

        if turn is None or self._task is not None:
            await self.send(
                ErrorEvent(
                    turn_id=turn.turn_id if turn is not None else None,
                    code="invalid_state",
                    message="Start a recording before sending audio.",
                )
            )
            return

        try:
            self._audio.append(chunk)
        except ValueError:
            self._turn = None
            self._audio.clear()
            await self.send(
                ErrorEvent(
                    turn_id=turn.turn_id,
                    code="invalid_audio",
                    message="Invalid audio chunk or recording limit exceeded.",
                )
            )

    async def close(self) -> None:
        self._closed = True
        await self._stop_turn()
        self._history.clear()

    async def _stop_turn(self) -> None:
        task = self._task
        self._task = None
        self._turn = None
        self._audio.clear()

        if task is not None:
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)

    async def _run_turn(self, turn: StartEvent, audio_wav: bytes) -> None:
        history: list[HistoryMessage] = []

        for user, assistant in self._history:
            history.append(HistoryMessage(role="user", content=user))
            history.append(HistoryMessage(role="assistant", content=assistant))

        transcript = ""

        try:
            async with aclosing(
                self._service.stream_turn(
                    scope=self._scope,
                    locale=self._locale,
                    turn=turn,
                    audio_wav=audio_wav,
                    history=history,
                )
            ) as events:
                async for event in events:
                    if self._turn is not turn:
                        return

                    if isinstance(event, TranscriptEvent):
                        transcript = event.text
                    elif isinstance(event, ReplyDoneEvent):
                        self._history.append((transcript[:4000], event.reply[:4000]))

                        while (
                            len(self._history) > MAX_HISTORY_TURNS
                            or sum(len(u) + len(a) for u, a in self._history)
                            > MAX_HISTORY_CHARACTERS
                        ):
                            self._history.pop(0)

                        self._turn = None
                    elif isinstance(event, ErrorEvent):
                        self._turn = None

                    await self.send(event)
        except Exception:
            if self._turn is turn:
                self._turn = None
                await self.send(
                    ErrorEvent(
                        turn_id=turn.turn_id,
                        code="internal_error",
                        message="The voice turn could not be completed.",
                    )
                )
        finally:
            if self._turn is turn:
                self._turn = None

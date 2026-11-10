from typing import Annotated, Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    TypeAdapter,
)

from src.assistant.contracts import Action, Citation


TurnId = Annotated[
    str,
    StringConstraints(
        min_length=1,
        max_length=64,
        pattern=r"^[A-Za-z0-9_-]+$",
    ),
]

LanguageCode = Annotated[
    str,
    StringConstraints(pattern=r"^[a-z]{2,3}$"),
]

ErrorCode = Literal[
    "invalid_event",
    "invalid_state",
    "invalid_audio",
    "empty_transcript",
    "transcription_failed",
    "generation_failed",
    "internal_error",
]


class _Event(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        strict=True,
        frozen=True,
        hide_input_in_errors=True,
    )


class StartEvent(_Event):
    type: Literal["start"] = "start"
    turn_id: TurnId
    language: LanguageCode | None = None


class CommitEvent(_Event):
    type: Literal["commit"] = "commit"
    turn_id: TurnId


class CancelEvent(_Event):
    type: Literal["cancel"] = "cancel"
    turn_id: TurnId


class StartedEvent(_Event):
    type: Literal["started"] = "started"
    turn_id: TurnId


class TranscriptEvent(_Event):
    type: Literal["transcript"] = "transcript"
    turn_id: TurnId
    text: str = Field(min_length=1, repr=False)


class ReplyDeltaEvent(_Event):
    type: Literal["reply_delta"] = "reply_delta"
    turn_id: TurnId
    text: str = Field(min_length=1, repr=False)


class ReplyDoneEvent(_Event):
    type: Literal["reply_done"] = "reply_done"
    turn_id: TurnId
    reply: str = Field(min_length=1, max_length=16_000, repr=False)
    citations: list[Citation] = Field(default_factory=list, max_length=20)
    actions: list[Action] = Field(default_factory=list, max_length=5)


class CancelledEvent(_Event):
    type: Literal["cancelled"] = "cancelled"
    turn_id: TurnId


class ErrorEvent(_Event):
    type: Literal["error"] = "error"
    turn_id: TurnId | None = None
    code: ErrorCode
    message: str = Field(min_length=1, max_length=256)


ClientEvent = Annotated[
    StartEvent | CommitEvent | CancelEvent,
    Field(discriminator="type"),
]

ServerEvent = Annotated[
    StartedEvent
    | TranscriptEvent
    | ReplyDeltaEvent
    | ReplyDoneEvent
    | CancelledEvent
    | ErrorEvent,
    Field(discriminator="type"),
]

_CLIENT_EVENT_ADAPTER = TypeAdapter(ClientEvent)


def parse_client_event(payload: str) -> ClientEvent:
    return _CLIENT_EVENT_ADAPTER.validate_json(payload)

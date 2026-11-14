from typing import Annotated, Literal
from urllib.parse import urlsplit

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    SecretStr,
    StringConstraints,
    field_validator,
)


Locale = Literal["fr", "ar", "ary", "en"]
Mode = Literal["test", "live"]
Identifier = Annotated[
    str,
    StringConstraints(
        pattern=r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"
    ),
]
MinorAmount = Annotated[str, StringConstraints(pattern=r"^(0|[1-9][0-9]*)$")]
PositiveAmount = Annotated[str, StringConstraints(pattern=r"^[1-9][0-9]*$")]
RefundReason = Literal["requested_by_customer", "duplicate", "fraudulent"]


class Contract(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        strict=True,
        frozen=True,
        populate_by_name=True,
        hide_input_in_errors=True,
    )


class AssistantScope(Contract):
    user_id: Identifier = Field(alias="userId", repr=False)
    merchant_id: Identifier = Field(alias="merchantId", repr=False)
    mode: Mode
    tool_token: SecretStr = Field(
        alias="toolToken", min_length=1, max_length=2048, repr=False
    )

    @field_validator("tool_token")
    @classmethod
    def validate_token(cls, value: SecretStr) -> SecretStr:
        if not all(33 <= ord(c) <= 126 for c in value.get_secret_value()):
            raise ValueError("Tool token must contain printable ASCII without spaces.")
        return value


class HistoryMessage(Contract):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=4000, repr=False)


class ChatRequest(Contract):
    scope: AssistantScope
    message: str = Field(min_length=1, max_length=4000, repr=False)
    locale: Locale = "en"
    history: list[HistoryMessage] = Field(
        default_factory=list, max_length=8, repr=False
    )


class Citation(Contract):
    title: str = Field(min_length=1, max_length=300)
    url: str = Field(min_length=1, max_length=2048)

    @field_validator("url")
    @classmethod
    def validate_url(cls, value: str) -> str:
        from ipaddress import ip_address

        url = urlsplit(value)
        # Accessing .port also rejects malformed and out-of-range URL ports.
        _ = url.port
        host = url.hostname or ""
        if (
            url.scheme != "https"
            or not host
            or "." not in host
            or url.username is not None
            or url.password is not None
            or any(c.isspace() or ord(c) < 33 for c in value)
        ):
            raise ValueError(
                "Citation must be an HTTPS domain URL without credentials."
            )
        try:
            ip_address(host)
        except ValueError:
            pass
        else:
            raise ValueError("Citation must use a domain name.")
        if host == "localhost" or host.endswith((".localhost", ".local", ".internal")):
            raise ValueError("Citation must use a public domain.")
        return value


class RefundProposal(Contract):
    type: Literal["refund_proposal"] = "refund_proposal"
    requiresConfirmation: Literal[True] = True
    paymentId: Identifier
    amountMinor: PositiveAmount
    reason: RefundReason


class PayoutProposal(Contract):
    type: Literal["payout_proposal"] = "payout_proposal"
    requiresConfirmation: Literal[True] = True
    walletId: Identifier
    accountId: Identifier
    amountMinor: PositiveAmount


Action = Annotated[RefundProposal | PayoutProposal, Field(discriminator="type")]


class AssistantResponse(Contract):
    reply: str = Field(min_length=1, max_length=16_000, repr=False)
    citations: list[Citation] = Field(default_factory=list, max_length=20)
    actions: list[Action] = Field(default_factory=list, max_length=5)


class ReplyDelta(Contract):
    text: str = Field(min_length=1, repr=False)


class ReplyComplete(Contract):
    response: AssistantResponse


AssistantEvent = ReplyDelta | ReplyComplete

class AssistantGenerationDeltaData(Contract):
    text: str = Field(min_length=1, max_length=16_000, repr=False)


class AssistantGenerationDeltaEvent(Contract):
    type: Literal["assistant.reply.delta"] = "assistant.reply.delta"
    data: AssistantGenerationDeltaData = Field(repr=False)


class AssistantGenerationCompleteEvent(Contract):
    type: Literal["assistant.reply.complete"] = "assistant.reply.complete"
    data: AssistantResponse = Field(repr=False)


class AssistantGenerationErrorData(Contract):
    code: Literal["access_denied", "assistant_unavailable"]


class AssistantGenerationErrorEvent(Contract):
    type: Literal["assistant.reply.error"] = "assistant.reply.error"
    data: AssistantGenerationErrorData


AssistantGenerationEvent = Annotated[
    AssistantGenerationDeltaEvent
    | AssistantGenerationCompleteEvent
    | AssistantGenerationErrorEvent,
    Field(discriminator="type"),
]
from typing import Annotated, Literal
from unicodedata import category
from urllib.parse import urlsplit

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    SecretStr,
    StringConstraints,
    field_validator,
)


Locale = Literal["fr", "ar", "ary", "en"]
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


class ChatScope(Contract):
    user_id: Identifier = Field(alias="userId", repr=False)
    merchant_id: Identifier = Field(alias="merchantId", repr=False)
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
    scope: ChatScope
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
    sourceAccountId: Identifier
    recipientId: Identifier
    amountMinor: PositiveAmount


class TransferProposal(Contract):
    type: Literal["transfer_proposal"] = "transfer_proposal"
    requiresConfirmation: Literal[True] = True
    sourceAccountId: Identifier
    destinationAccountId: Identifier
    amountMinor: PositiveAmount


def _bounded_billing_amount(value: str) -> str:
    if int(value) > 2**63 - 1:
        raise ValueError("Amount exceeds BIGINT bounds.")
    return value


def _validate_rule_name(value: str) -> str:
    if not value.strip() or any(category(char) == "Cc" for char in value):
        raise ValueError("Rule name must contain text without control characters.")
    return value


RuleName = Annotated[
    str, Field(min_length=1, max_length=200), AfterValidator(_validate_rule_name)
]
RuleMinorAmount = Annotated[
    MinorAmount, Field(max_length=19), AfterValidator(_bounded_billing_amount)
]
RulePositiveAmount = Annotated[
    PositiveAmount, Field(max_length=19), AfterValidator(_bounded_billing_amount)
]


class FixedRuleAllocation(Contract):
    type: Literal["fixed"]
    amountMinor: RulePositiveAmount


class PercentageRuleAllocation(Contract):
    type: Literal["percentage"]
    basisPoints: int = Field(ge=1, le=10_000)


MoneyRuleAllocation = Annotated[
    FixedRuleAllocation | PercentageRuleAllocation, Field(discriminator="type")
]


class PaymentSucceededTrigger(Contract):
    type: Literal["payment.succeeded"] = "payment.succeeded"
    walletId: Identifier
    minimumAmountMinor: RuleMinorAmount | None = Field(
        default=None, exclude_if=lambda value: value is None
    )


class SetEarmarkRuleAction(Contract):
    type: Literal["set_earmark"] = "set_earmark"
    earmarkId: Identifier
    allocation: MoneyRuleAllocation


class PaymentEarmarkRuleDefinition(Contract):
    name: RuleName
    trigger: PaymentSucceededTrigger
    action: SetEarmarkRuleAction
    dailyAmountCapMinor: RulePositiveAmount | None = None


class MoneyRuleProposal(Contract):
    type: Literal["money_rule_proposal"] = "money_rule_proposal"
    requiresConfirmation: Literal[True] = True
    definition: PaymentEarmarkRuleDefinition


Action = Annotated[
    RefundProposal | PayoutProposal | TransferProposal | MoneyRuleProposal,
    Field(discriminator="type"),
]


class ChatResponse(Contract):
    reply: str = Field(min_length=1, max_length=16_000, repr=False)
    citations: list[Citation] = Field(default_factory=list, max_length=20)
    actions: list[Action] = Field(default_factory=list, max_length=5)


class ReplyDelta(Contract):
    text: str = Field(min_length=1, repr=False)


class ReplyComplete(Contract):
    response: ChatResponse


ChatEvent = ReplyDelta | ReplyComplete

class ChatGenerationDeltaData(Contract):
    text: str = Field(min_length=1, max_length=16_000, repr=False)


class ChatGenerationDeltaEvent(Contract):
    type: Literal["chat.reply.delta"] = "chat.reply.delta"
    data: ChatGenerationDeltaData = Field(repr=False)


class ChatGenerationCompleteEvent(Contract):
    type: Literal["chat.reply.complete"] = "chat.reply.complete"
    data: ChatResponse = Field(repr=False)


class ChatGenerationErrorData(Contract):
    code: Literal["access_denied", "chat_unavailable"]


class ChatGenerationErrorEvent(Contract):
    type: Literal["chat.reply.error"] = "chat.reply.error"
    data: ChatGenerationErrorData


ChatGenerationEvent = Annotated[
    ChatGenerationDeltaEvent
    | ChatGenerationCompleteEvent
    | ChatGenerationErrorEvent,
    Field(discriminator="type"),
]

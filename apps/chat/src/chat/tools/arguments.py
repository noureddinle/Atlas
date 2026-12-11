from typing import Annotated, Literal

from pydantic import Field, StringConstraints, field_validator

from src.chat.contracts import (
    Contract,
    Identifier,
    MoneyRuleAllocation,
    PositiveAmount,
    RefundReason,
    RuleMinorAmount,
    RuleName,
    RulePositiveAmount,
)
from src.chat.search import PublicTopic


class PageArguments(Contract):
    limit: int = Field(default=20, ge=1, le=50)
    cursor: Identifier | None = None


class WalletArguments(Contract):
    walletId: Identifier


class PaymentArguments(Contract):
    paymentId: Identifier


class PayoutArguments(Contract):
    payoutId: Identifier


class SettlementArguments(Contract):
    settlementId: Identifier


class NoArguments(Contract):
    pass


class SearchArguments(Contract):
    topic: PublicTopic

class DocumentSearchArguments(Contract):
    query: Annotated[
        str,
        StringConstraints(
            strip_whitespace=True, min_length=1, max_length=256, pattern=r"^[^\x00]+$"
        ),
    ]

    @field_validator("query")
    @classmethod
    def validate_query_length(cls, value: str) -> str:
        if len(value.encode("utf-16-le", errors="surrogatepass")) > 256 * 2:
            raise ValueError("Search query exceeds 256 UTF-16 code units.")
        return value

class RefundArguments(Contract):
    paymentId: Identifier
    amountMinor: PositiveAmount
    reason: RefundReason


class MoneyRuleProposalArguments(Contract):
    name: RuleName
    earmarkId: Identifier
    allocation: MoneyRuleAllocation
    minimumAmountMinor: RuleMinorAmount | None = None
    dailyAmountCapMinor: RulePositiveAmount | None = None


class PayoutProposalArguments(Contract):
    sourceAccountId: Identifier
    recipientId: Identifier
    amountMinor: PositiveAmount

class AccountListArguments(PageArguments):
    kind: Literal["main", "pot"] | None = None


class AccountArguments(Contract):
    accountId: Identifier


class TransferArguments(Contract):
    transferId: Identifier


class PayoutQuoteArguments(Contract):
    """Fastify adds currency "MAD"; the model cannot choose it."""

    sourceAccountId: Identifier
    recipientId: Identifier
    amountMinor: PositiveAmount


class TransferProposalArguments(Contract):
    sourceAccountId: Identifier
    destinationAccountId: Identifier
    amountMinor: PositiveAmount

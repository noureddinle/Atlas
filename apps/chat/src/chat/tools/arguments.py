from typing import Literal

from pydantic import Field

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

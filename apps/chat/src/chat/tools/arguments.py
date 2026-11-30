from pydantic import Field

from src.chat.contracts import (
    Contract,
    Identifier,
    PositiveAmount,
    RefundReason,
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


class PayoutProposalArguments(Contract):
    sourceAccountId: Identifier
    recipientId: Identifier
    amountMinor: PositiveAmount

class PayoutQuoteArguments(Contract):
    sourceAccountId: Identifier
    amountMinor: PositiveAmount


class TransferProposalArguments(Contract):
    sourceAccountId: Identifier
    destinationAccountId: Identifier
    amountMinor: PositiveAmount
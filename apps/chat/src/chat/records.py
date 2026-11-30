from typing import Generic, Literal, TypeVar

from pydantic import Field

from src.chat.contracts import (
    Contract,
    Identifier,
    MinorAmount,
    PositiveAmount,
)


class MerchantRecord(Contract):
    id: Identifier
    merchantId: Identifier


class Wallet(MerchantRecord):
    currency: Literal["MAD"]
    status: Literal["active", "frozen", "closed"]
    tier: Literal["level_1", "level_2", "level_3"]
    createdAt: str
    updatedAt: str


class Balance(Contract):
    pendingMinor: MinorAmount
    availableMinor: MinorAmount
    reservedMinor: MinorAmount


class WalletBalance(Contract):
    wallet: Wallet
    balance: Balance


class Payment(MerchantRecord):
    walletId: Identifier
    paymentLinkId: Identifier | None
    status: Literal[
        "created",
        "pending",
        "succeeded",
        "failed",
        "canceled",
        "refunded",
        "partially_refunded",
    ]
    amountMinor: PositiveAmount
    amountRefundedMinor: MinorAmount
    currency: Literal["MAD"]
    orderRef: str = Field(min_length=1, max_length=200)
    failureCode: str | None = Field(max_length=64)
    succeededAt: str | None
    createdAt: str
    updatedAt: str
    version: int = Field(ge=0)


class PaymentResult(Contract):
    payment: Payment


class Payout(MerchantRecord):
    sourceAccountId: Identifier
    recipientId: Identifier
    status: Literal["requested", "processing", "paid", "failed", "canceled"]
    amountMinor: PositiveAmount
    feeMinor: MinorAmount
    currency: Literal["MAD"]
    requestedAt: str
    paidAt: str | None
    updatedAt: str


class PayoutResult(Contract):
    payout: Payout


class Settlement(MerchantRecord):
    walletId: Identifier
    currency: Literal["MAD"]
    periodStart: str
    periodEnd: str
    grossMinor: MinorAmount
    feesMinor: MinorAmount
    netMinor: MinorAmount
    settledAt: str
    createdAt: str


class SettlementResult(Contract):
    settlement: Settlement


class Recipient(Contract):
    recipientId: Identifier
    label: str = Field(min_length=1, max_length=120)
    currency: Literal["MAD"]
    active: bool


class Recipients(Contract):
    merchantId: Identifier
    items: list[Recipient] = Field(max_length=50)


AccountStatus = Literal["opening", "active", "frozen", "closing", "failed", "closed"]


class AccountBalance(Contract):
    availableMinor: MinorAmount
    reservedMinor: MinorAmount


class Account(MerchantRecord):
    """Main account or a pot. For Main, id is its wallet id."""

    kind: Literal["main", "pot"]
    label: str = Field(min_length=1, max_length=120)
    status: AccountStatus
    currency: Literal["MAD"]
    balance: AccountBalance


class Accounts(Contract):
    merchantId: Identifier
    items: list[Account] = Field(max_length=50)


class PayoutQuote(Contract):
    """Fee computed by Fastify with the same rule the payout service uses."""

    merchantId: Identifier
    sourceAccountId: Identifier
    amountMinor: PositiveAmount
    feeMinor: MinorAmount
    totalMinor: PositiveAmount


Item = TypeVar("Item")


class Page(Contract, Generic[Item]):
    items: list[Item] = Field(max_length=50)
    nextCursor: str | None = Field(max_length=512)

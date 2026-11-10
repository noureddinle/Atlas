from typing import Generic, Literal, TypeVar

from pydantic import Field

from src.assistant.contracts import (
    Contract,
    Identifier,
    MinorAmount,
    Mode,
    PositiveAmount,
)


class MerchantRecord(Contract):
    id: Identifier
    merchantId: Identifier
    mode: Mode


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
    walletId: Identifier
    bankAccountId: Identifier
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


class PayoutDestination(Contract):
    bankAccountId: Identifier
    label: str = Field(min_length=1, max_length=120)
    currency: Literal["MAD"]
    verified: bool


class PayoutDestinations(Contract):
    merchantId: Identifier
    mode: Mode
    items: list[PayoutDestination] = Field(max_length=50)


Item = TypeVar("Item")


class Page(Contract, Generic[Item]):
    items: list[Item] = Field(max_length=50)
    nextCursor: str | None = Field(max_length=512)

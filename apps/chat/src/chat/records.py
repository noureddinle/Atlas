from typing import Generic, Literal, Self, TypeVar

from pydantic import Field, model_validator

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
    """Mirror of the contract's WalletBalanceSchema."""

    pendingMinor: MinorAmount
    availableMinor: MinorAmount
    reservedMinor: MinorAmount
    potsMinor: MinorAmount
    earmarkedMinor: MinorAmount
    freeToPayOutMinor: MinorAmount
    earmarksOverallocated: bool


class WalletBalance(Contract):
    wallet: Wallet
    balance: Balance


class Payment(MerchantRecord):
    walletId: Identifier
    customerId: Identifier | None = None
    paymentLinkId: Identifier | None
    invoiceId: Identifier | None = None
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


class Earmark(MerchantRecord):
    walletId: Identifier
    name: str = Field(min_length=1, max_length=200)
    amountMinor: MinorAmount
    targetAmountMinor: PositiveAmount | None
    archivedAt: str | None
    createdAt: str
    updatedAt: str


class PayoutReturn(Contract):
    amountMinor: PositiveAmount
    creditedAccountId: Identifier
    reasonCode: Literal[
        "account_closed", "invalid_destination", "compliance_rejected", "bank_returned"
    ]
    returnedAt: str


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
    payout_return: PayoutReturn | None = Field(default=None, alias="return")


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


class ChatRecipient(MerchantRecord):
    """Mirror of ChatRecipientSchema: no holder name, bank or RIB digits."""

    displayName: str = Field(min_length=1, max_length=200)
    status: Literal["pending_confirmation", "active", "disabled"]


class ChatRecipients(Contract):
    merchantId: Identifier
    items: list[ChatRecipient] = Field(max_length=50)


class Account(MerchantRecord):
    """Mirror of the contract's AccountSchema (Main or pot)."""

    mainAccountId: Identifier
    mainAccountOpeningId: Identifier | None
    currency: Literal["MAD"]
    ribLast4: str | None = Field(pattern=r"^[0-9]{4}$")
    createdAt: str
    updatedAt: str
    kind: Literal["main", "pot"]
    status: Literal["opening", "active", "frozen", "closing", "closed", "failed"]
    name: str | None = Field(max_length=200)
    targetAmountMinor: PositiveAmount | None
    closedAt: str | None


class AccountBalance(Contract):
    availableMinor: MinorAmount
    pendingMinor: MinorAmount
    reservedMinor: MinorAmount


class AccountBalanceResult(Contract):
    account: Account
    balance: AccountBalance


class PayoutQuote(Contract):
    amountMinor: PositiveAmount
    feeMinor: MinorAmount
    totalMinor: PositiveAmount
    currency: Literal["MAD"]
    earmarkedMinor: MinorAmount
    freeToPayOutMinor: MinorAmount
    earmarksOverallocated: bool


class PayoutQuoteResult(Contract):
    """Mirror of PayoutQuoteResponseSchema. It does not echo the request, so the
    session binds it to the arguments that produced it."""

    quote: PayoutQuote


class Transfer(MerchantRecord):
    mainAccountId: Identifier
    sourceAccountId: Identifier
    destinationAccountId: Identifier
    amountMinor: PositiveAmount
    currency: Literal["MAD"]
    status: Literal["pending", "processing", "succeeded", "failed", "canceled"]
    failureCode: (
        Literal[
            "wallet_not_eligible",
            "pot_not_eligible",
            "limits_exceeded",
            "provider_rejected",
            "transfer_failed",
        ]
        | None
    )
    startedAt: str | None
    completedAt: str | None
    createdAt: str
    updatedAt: str


class TransferResult(Contract):
    transfer: Transfer


Item = TypeVar("Item")

class DocumentSearchHit(Contract):
    fileId: Identifier
    filename: str = Field(min_length=1, max_length=255)
    page: int = Field(ge=1, le=30)
    start: int = Field(ge=0)
    end: int = Field(gt=0)
    text: str = Field(min_length=1, max_length=1200, repr=False)

    @model_validator(mode="after")
    def validate_offsets(self) -> Self:
        if self.end - self.start != len(self.text):
            raise ValueError("Offsets must match the excerpt length.")
        return self


class DocumentSearchResult(Contract):
    items: list[DocumentSearchHit] = Field(max_length=8)

class Page(Contract, Generic[Item]):
    items: list[Item] = Field(max_length=100)
    nextCursor: str | None = Field(max_length=512)

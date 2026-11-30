"""Python records must accept exactly what the TypeScript contract sends.

These fixtures copy the contract's current shapes. When a contract schema changes,
update the fixture here; a failing test means the Python mirror is out of date.
"""

from src.chat.records import Payment, Payout, WalletBalance

ID = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001"
MERCHANT = "aaaaaaaa-aaaa-4aaa-8aaa-000000000002"
TIME = "2026-11-30T10:00:00Z"


def test_wallet_balance_has_pot_and_earmark_fields():
    WalletBalance.model_validate(
        {
            "wallet": {
                "id": ID,
                "merchantId": MERCHANT,
                "currency": "MAD",
                "status": "active",
                "tier": "level_2",
                "createdAt": TIME,
                "updatedAt": TIME,
            },
            "balance": {
                "pendingMinor": "0",
                "availableMinor": "100000",
                "reservedMinor": "0",
                "potsMinor": "20000",
                "earmarkedMinor": "5000",
                "freeToPayOutMinor": "95000",
                "earmarksOverallocated": False,
            },
        }
    )


def test_payment_accepts_customer_and_invoice_links():
    payment = {
        "id": ID,
        "merchantId": MERCHANT,
        "walletId": ID,
        "customerId": ID,
        "paymentLinkId": None,
        "invoiceId": None,
        "status": "succeeded",
        "amountMinor": "10000",
        "amountRefundedMinor": "0",
        "currency": "MAD",
        "orderRef": "ORDER-1",
        "failureCode": None,
        "succeededAt": TIME,
        "createdAt": TIME,
        "updatedAt": TIME,
        "version": 1,
    }
    Payment.model_validate(payment)
    # Older responses omit the optional links.
    Payment.model_validate({k: v for k, v in payment.items() if k not in ("customerId", "invoiceId")})


def test_payout_accepts_a_return_and_keeps_its_json_name():
    payout = Payout.model_validate(
        {
            "id": ID,
            "merchantId": MERCHANT,
            "sourceAccountId": ID,
            "recipientId": ID,
            "status": "paid",
            "amountMinor": "10000",
            "feeMinor": "200",
            "currency": "MAD",
            "requestedAt": TIME,
            "paidAt": TIME,
            "updatedAt": TIME,
            "return": {
                "amountMinor": "10000",
                "creditedAccountId": ID,
                "reasonCode": "bank_returned",
                "returnedAt": TIME,
            },
        }
    )
    assert payout.payout_return is not None
    assert "return" in payout.model_dump(mode="json", by_alias=True)
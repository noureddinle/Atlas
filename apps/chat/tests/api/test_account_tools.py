import json

import pytest

from src.chat.contracts import ChatScope
from src.chat.errors import ToolFailure
from src.chat.tools import ToolSession


MERCHANT = "aaaaaaaa-aaaa-4aaa-8aaa-000000000002"
OTHER_MERCHANT = "aaaaaaaa-aaaa-4aaa-8aaa-000000000009"
MAIN = "bbbbbbbb-bbbb-4bbb-8bbb-000000000001"
TVA = "bbbbbbbb-bbbb-4bbb-8bbb-000000000002"
OPENING_POT = "bbbbbbbb-bbbb-4bbb-8bbb-000000000003"
RECIPIENT = "cccccccc-cccc-4ccc-8ccc-000000000001"
INACTIVE_RECIPIENT = "cccccccc-cccc-4ccc-8ccc-000000000002"

SCOPE = ChatScope(
    userId="aaaaaaaa-aaaa-4aaa-8aaa-000000000001",
    merchantId=MERCHANT,
    toolToken="synthetic-private-read-grant",
)


def account(account_id, kind, label, status, available, merchant=MERCHANT):
    return {
        "id": account_id,
        "merchantId": merchant,
        "kind": kind,
        "label": label,
        "status": status,
        "currency": "MAD",
        "balance": {"availableMinor": available, "reservedMinor": "0"},
    }


def accounts_response(merchant=MERCHANT, account_merchant=MERCHANT):
    return {
        "merchantId": merchant,
        "items": [
            account(MAIN, "main", "Main", "active", "100000", account_merchant),
            account(TVA, "pot", "TVA", "active", "20000", account_merchant),
            account(OPENING_POT, "pot", "Loyer", "opening", "0", account_merchant),
        ],
    }


RECIPIENTS = {
    "merchantId": MERCHANT,
    "items": [
        {"recipientId": RECIPIENT, "label": "Attijari", "currency": "MAD", "active": True},
        {
            "recipientId": INACTIVE_RECIPIENT,
            "label": "Supplier",
            "currency": "MAD",
            "active": False,
        },
    ],
}


def quote(source, amount, fee, total=None, merchant=MERCHANT):
    return {
        "merchantId": merchant,
        "sourceAccountId": source,
        "amountMinor": amount,
        "feeMinor": fee,
        "totalMinor": total or str(int(amount) + int(fee)),
    }


class FakeAPI:
    """Answers read tools the way Fastify would; records every call."""

    def __init__(self, responses):
        self.responses = responses
        self.calls = []

    async def call(self, *, scope, name, arguments, result_type):
        self.calls.append((name, arguments.model_dump()))
        response = self.responses[name]
        if callable(response):
            response = response(arguments)
        if isinstance(response, ToolFailure):
            raise response
        return result_type.model_validate(response)


def session(**responses):
    defaults = {
        "list_accounts": accounts_response(),
        "list_recipients": RECIPIENTS,
        "quote_payout": lambda args: quote(
            args.sourceAccountId, args.amountMinor, str(int(args.amountMinor) * 2 // 100)
        ),
    }
    defaults.update(responses)
    return ToolSession(api=FakeAPI(defaults), search=None, scope=SCOPE, locale="fr")


async def run(tool_session, name, **arguments):
    return await tool_session.execute(name, json.dumps(arguments))


# --- Transfers between own accounts -------------------------------------------------


async def test_transfer_requires_accounts_read_in_this_turn():
    s = session()
    result = await run(
        s, "propose_transfer", sourceAccountId=MAIN, destinationAccountId=TVA, amountMinor="5000"
    )
    assert result == {"error": "read_active_account_first"}
    assert s.actions == []


async def test_transfer_from_main_to_pot_creates_unexecuted_card():
    s = session()
    await run(s, "list_accounts")
    result = await run(
        s, "propose_transfer", sourceAccountId=MAIN, destinationAccountId=TVA, amountMinor="5000"
    )
    assert result["executed"] is False
    assert result["proposal"]["type"] == "transfer_proposal"
    assert result["proposal"]["requiresConfirmation"] is True
    assert len(s.actions) == 1


async def test_transfer_rejects_same_account_inactive_pot_and_overdraw():
    s = session()
    await run(s, "list_accounts")
    same = await run(
        s, "propose_transfer", sourceAccountId=MAIN, destinationAccountId=MAIN, amountMinor="1"
    )
    opening = await run(
        s,
        "propose_transfer",
        sourceAccountId=MAIN,
        destinationAccountId=OPENING_POT,
        amountMinor="1",
    )
    too_much = await run(
        s, "propose_transfer", sourceAccountId=TVA, destinationAccountId=MAIN, amountMinor="20001"
    )
    assert same == {"error": "same_source_and_destination"}
    assert opening == {"error": "read_active_account_first"}
    assert too_much == {"error": "amount_exceeds_available_balance"}
    assert s.actions == []


# --- Payouts ---------------------------------------------------------------------------


async def test_payout_requires_quote_and_active_recipient():
    s = session()
    await run(s, "list_accounts")
    no_recipient = await run(
        s, "propose_payout", sourceAccountId=MAIN, recipientId=RECIPIENT, amountMinor="10000"
    )
    await run(s, "list_recipients")
    no_quote = await run(
        s, "propose_payout", sourceAccountId=MAIN, recipientId=RECIPIENT, amountMinor="10000"
    )
    inactive = await run(
        s,
        "propose_payout",
        sourceAccountId=MAIN,
        recipientId=INACTIVE_RECIPIENT,
        amountMinor="10000",
    )
    assert no_recipient == {"error": "read_active_recipient_first"}
    assert no_quote == {"error": "quote_payout_first"}
    assert inactive == {"error": "read_active_recipient_first"}
    assert s.actions == []


async def test_payout_from_pot_with_quote_creates_card():
    s = session()
    await run(s, "list_accounts")
    await run(s, "list_recipients")
    await run(s, "quote_payout", sourceAccountId=TVA, amountMinor="10000")
    result = await run(
        s, "propose_payout", sourceAccountId=TVA, recipientId=RECIPIENT, amountMinor="10000"
    )
    assert result["proposal"]["type"] == "payout_proposal"
    assert result["executed"] is False


async def test_payout_checks_amount_plus_fee_against_available():
    # TVA holds 20,000 centimes. 19,800 + 2% fee (396) = 20,196 > 20,000.
    s = session()
    await run(s, "list_accounts")
    await run(s, "list_recipients")
    await run(s, "quote_payout", sourceAccountId=TVA, amountMinor="19800")
    result = await run(
        s, "propose_payout", sourceAccountId=TVA, recipientId=RECIPIENT, amountMinor="19800"
    )
    assert result == {"error": "amount_and_fee_exceed_available_balance"}


async def test_quote_for_another_amount_is_not_evidence():
    s = session()
    await run(s, "list_accounts")
    await run(s, "list_recipients")
    await run(s, "quote_payout", sourceAccountId=MAIN, amountMinor="5000")
    result = await run(
        s, "propose_payout", sourceAccountId=MAIN, recipientId=RECIPIENT, amountMinor="9000"
    )
    assert result == {"error": "quote_payout_first"}


# --- Server responses are checked, never trusted blindly -------------------------------


@pytest.mark.parametrize(
    "responses",
    [
        {"list_accounts": accounts_response(merchant=OTHER_MERCHANT)},
        {"list_accounts": accounts_response(account_merchant=OTHER_MERCHANT)},
        {"list_recipients": {**RECIPIENTS, "merchantId": OTHER_MERCHANT}},
    ],
)
async def test_records_from_another_merchant_are_rejected(responses):
    s = session(**responses)
    name = next(iter(responses))
    assert await run(s, name) == {"error": "invalid_response"}


@pytest.mark.parametrize(
    "bad_quote",
    [
        lambda args: quote(TVA, args.amountMinor, "100"),  # different source
        lambda args: quote(args.sourceAccountId, "1", "100"),  # different amount
        lambda args: quote(args.sourceAccountId, args.amountMinor, "100", total="1"),  # bad sum
        lambda args: quote(
            args.sourceAccountId, args.amountMinor, "100", merchant=OTHER_MERCHANT
        ),
    ],
)
async def test_inconsistent_quotes_are_rejected(bad_quote):
    s = session(quote_payout=bad_quote)
    result = await run(s, "quote_payout", sourceAccountId=MAIN, amountMinor="5000")
    assert result == {"error": "invalid_response"}


async def test_failed_accounts_read_leaves_no_evidence():
    s = session(list_accounts=ToolFailure("upstream_unavailable"))
    assert await run(s, "list_accounts") == {"error": "upstream_unavailable"}
    result = await run(
        s, "propose_transfer", sourceAccountId=MAIN, destinationAccountId=TVA, amountMinor="1"
    )
    assert result == {"error": "read_active_account_first"}
"""Proposal evidence rules for the account tools, using the contract's real shapes."""

import json

import pytest
from pydantic import ValidationError

from src.chat.contracts import ChatScope
from src.chat.errors import ToolFailure
from src.chat.tools import ToolSession, tool_definitions


MERCHANT = "aaaaaaaa-aaaa-4aaa-8aaa-000000000002"
OTHER_MERCHANT = "aaaaaaaa-aaaa-4aaa-8aaa-000000000009"
MAIN = "bbbbbbbb-bbbb-4bbb-8bbb-000000000001"
TVA = "bbbbbbbb-bbbb-4bbb-8bbb-000000000002"
OPENING_POT = "bbbbbbbb-bbbb-4bbb-8bbb-000000000003"
OTHER_MAIN = "bbbbbbbb-bbbb-4bbb-8bbb-000000000004"
FOREIGN_POT = "bbbbbbbb-bbbb-4bbb-8bbb-000000000005"
RECIPIENT = "cccccccc-cccc-4ccc-8ccc-000000000001"
PENDING_RECIPIENT = "cccccccc-cccc-4ccc-8ccc-000000000002"
EARMARK = "cccccccc-cccc-4ccc-8ccc-000000000003"
TIME = "2026-11-30T10:00:00Z"

SCOPE = ChatScope(
    userId="aaaaaaaa-aaaa-4aaa-8aaa-000000000001",
    merchantId=MERCHANT,
    toolToken="synthetic-private-read-grant",
)


def account(account_id, kind, status, *, main=MAIN, merchant=MERCHANT, name=None):
    return {
        "id": account_id,
        "merchantId": merchant,
        "mainAccountId": main if kind == "pot" else account_id,
        "mainAccountOpeningId": None,
        "currency": "MAD",
        "ribLast4": None,
        "createdAt": TIME,
        "updatedAt": TIME,
        "kind": kind,
        "status": status,
        "name": None if kind == "main" else (name or "Pot"),
        "targetAmountMinor": None,
        "closedAt": None,
    }


ACCOUNTS = {
    MAIN: account(MAIN, "main", "active"),
    TVA: account(TVA, "pot", "active", name="TVA"),
    OPENING_POT: account(OPENING_POT, "pot", "opening", name="Loyer"),
    FOREIGN_POT: account(FOREIGN_POT, "pot", "active", main=OTHER_MAIN, name="Other"),
}
AVAILABLE = {MAIN: "100000", TVA: "20000", OPENING_POT: "0", FOREIGN_POT: "50000"}


def accounts_page(merchant=MERCHANT):
    return {
        "items": [{**item, "merchantId": merchant} for item in ACCOUNTS.values()],
        "nextCursor": None,
    }


def balance(args):
    return {
        "account": ACCOUNTS[args.accountId],
        "balance": {
            "availableMinor": AVAILABLE[args.accountId],
            "pendingMinor": "0",
            "reservedMinor": "0",
        },
    }


RECIPIENTS = {
    "merchantId": MERCHANT,
    "items": [
        {"id": RECIPIENT, "merchantId": MERCHANT, "displayName": "Attijari", "status": "active"},
        {
            "id": PENDING_RECIPIENT,
            "merchantId": MERCHANT,
            "displayName": "Supplier",
            "status": "pending_confirmation",
        },
    ],
}


def quote(args, *, free=None, fee=None, amount=None, total=None):
    """Server quote: 2% fee. `free` defaults to the source account's available balance."""
    amount = amount or args.amountMinor
    fee = fee if fee is not None else str(int(amount) * 2 // 100)
    return {
        "quote": {
            "amountMinor": amount,
            "feeMinor": fee,
            "totalMinor": total or str(int(amount) + int(fee)),
            "currency": "MAD",
            "earmarkedMinor": "0",
            "freeToPayOutMinor": free or AVAILABLE[args.sourceAccountId],
            "earmarksOverallocated": False,
        }
    }


class FakeAPI:
    """Answers read tools the way Fastify would, and validates like MerchantAPIClient."""

    def __init__(self, responses):
        self.responses = responses

    async def call(self, *, scope, name, arguments, result_type):
        response = self.responses[name]
        if callable(response):
            response = response(arguments)
        if isinstance(response, ToolFailure):
            raise response
        try:
            return result_type.model_validate(response)
        except ValidationError:
            raise ToolFailure("invalid_response") from None


def session(**responses):
    defaults = {
        "list_accounts": accounts_page(),
        "get_account_balance": balance,
        "list_recipients": RECIPIENTS,
        "quote_payout": quote,
    }
    defaults.update(responses)
    return ToolSession(api=FakeAPI(defaults), search=None, scope=SCOPE, locale="fr")


async def run(tool_session, tool_name, **arguments):
    return await tool_session.execute(tool_name, json.dumps(arguments))


async def ready_for_payout(s, source, amount):
    await run(s, "list_accounts")
    await run(s, "list_recipients")
    return await run(s, "quote_payout", sourceAccountId=source, recipientId=RECIPIENT, amountMinor=amount)


# --- Transfers between own accounts -------------------------------------------------


async def test_transfer_needs_accounts_and_source_balance():
    s = session()
    args = {"sourceAccountId": MAIN, "destinationAccountId": TVA, "amountMinor": "5000"}
    assert await run(s, "propose_transfer", **args) == {"error": "read_active_account_first"}
    await run(s, "list_accounts")
    assert await run(s, "propose_transfer", **args) == {
        "error": "read_source_account_balance_first"
    }
    await run(s, "get_account_balance", accountId=MAIN)
    result = await run(s, "propose_transfer", **args)
    assert result["executed"] is False
    assert result["proposal"]["type"] == "transfer_proposal"
    assert result["proposal"]["requiresConfirmation"] is True


async def test_transfer_rejects_bad_routes_and_overdraw():
    s = session()
    await run(s, "list_accounts")
    await run(s, "get_account_balance", accountId=TVA)
    same = await run(
        s, "propose_transfer", sourceAccountId=TVA, destinationAccountId=TVA, amountMinor="1"
    )
    opening = await run(
        s,
        "propose_transfer",
        sourceAccountId=TVA,
        destinationAccountId=OPENING_POT,
        amountMinor="1",
    )
    foreign = await run(
        s,
        "propose_transfer",
        sourceAccountId=TVA,
        destinationAccountId=FOREIGN_POT,
        amountMinor="1",
    )
    too_much = await run(
        s, "propose_transfer", sourceAccountId=TVA, destinationAccountId=MAIN, amountMinor="20001"
    )
    assert same == {"error": "same_source_and_destination"}
    assert opening == {"error": "read_active_account_first"}
    assert foreign == {"error": "accounts_not_under_same_main_account"}
    assert too_much == {"error": "amount_exceeds_available_balance"}
    assert s.actions == []


# --- Payouts ---------------------------------------------------------------------------


async def test_payout_requires_account_recipient_and_matching_quote():
    s = session()
    args = {"sourceAccountId": TVA, "recipientId": RECIPIENT, "amountMinor": "10000"}
    assert await run(s, "propose_payout", **args) == {"error": "read_active_account_first"}
    await run(s, "list_accounts")
    assert await run(s, "propose_payout", **args) == {"error": "read_active_recipient_first"}
    await run(s, "list_recipients")
    assert await run(s, "propose_payout", **args) == {"error": "quote_payout_first"}
    await run(s, "quote_payout", **args)
    result = await run(s, "propose_payout", **args)
    assert result["proposal"]["type"] == "payout_proposal"
    assert result["executed"] is False


async def test_pending_recipient_cannot_be_paid():
    s = session()
    await ready_for_payout(s, MAIN, "1000")
    result = await run(
        s, "propose_payout", sourceAccountId=MAIN, recipientId=PENDING_RECIPIENT, amountMinor="1000"
    )
    assert result == {"error": "read_active_recipient_first"}


async def test_payout_uses_the_server_total_and_free_amount():
    # TVA holds 20,000. 19,800 + 2% fee (396) = 20,196 > 20,000 free to pay out.
    s = session()
    await ready_for_payout(s, TVA, "19800")
    result = await run(
        s, "propose_payout", sourceAccountId=TVA, recipientId=RECIPIENT, amountMinor="19800"
    )
    assert result == {"error": "amount_and_fee_exceed_free_to_pay_out"}


async def test_earmarks_reduce_what_can_be_paid_out():
    s = session(quote_payout=lambda args: quote(args, free="5000"))
    await ready_for_payout(s, MAIN, "10000")
    result = await run(
        s, "propose_payout", sourceAccountId=MAIN, recipientId=RECIPIENT, amountMinor="10000"
    )
    assert result == {"error": "amount_and_fee_exceed_free_to_pay_out"}


async def test_quote_for_other_inputs_is_not_evidence():
    s = session()
    await ready_for_payout(s, MAIN, "5000")
    other_amount = await run(
        s, "propose_payout", sourceAccountId=MAIN, recipientId=RECIPIENT, amountMinor="9000"
    )
    other_source = await run(
        s, "propose_payout", sourceAccountId=TVA, recipientId=RECIPIENT, amountMinor="5000"
    )
    assert other_amount == {"error": "quote_payout_first"}
    assert other_source == {"error": "quote_payout_first"}


# --- Server responses are checked, never trusted blindly -------------------------------


@pytest.mark.parametrize(
    ("name", "arguments", "response"),
    [
        ("list_accounts", {}, accounts_page(merchant=OTHER_MERCHANT)),
        ("list_recipients", {}, {**RECIPIENTS, "merchantId": OTHER_MERCHANT}),
        (
            "list_recipients",
            {},
            {
                "merchantId": MERCHANT,
                "items": [{**RECIPIENTS["items"][0], "merchantId": OTHER_MERCHANT}],
            },
        ),
        (
            "get_account_balance",
            {"accountId": TVA},
            lambda args: {**balance(args), "account": ACCOUNTS[MAIN]},
        ),
    ],
)
async def test_mismatched_responses_are_rejected(name, arguments, response):
    s = session(**{name: response})
    assert await run(s, name, **arguments) == {"error": "invalid_response"}


@pytest.mark.parametrize(
    "bad_quote",
    [
        lambda args: quote(args, amount="1"),  # different amount
        lambda args: quote(args, total="1"),  # total is not amount + fee
    ],
)
async def test_inconsistent_quotes_are_rejected(bad_quote):
    s = session(quote_payout=bad_quote)
    result = await run(
        s, "quote_payout", sourceAccountId=MAIN, recipientId=RECIPIENT, amountMinor="5000"
    )
    assert result == {"error": "invalid_response"}


async def test_recipient_projection_with_bank_details_is_rejected():
    leaky = {
        "merchantId": MERCHANT,
        "items": [{**RECIPIENTS["items"][0], "ribLast4": "1234"}],
    }
    s = session(list_recipients=leaky)
    assert await run(s, "list_recipients") == {"error": "invalid_response"}


async def test_failed_read_leaves_no_evidence():
    s = session(list_accounts=ToolFailure("upstream_unavailable"))
    assert await run(s, "list_accounts") == {"error": "upstream_unavailable"}
    result = await run(
        s, "propose_transfer", sourceAccountId=MAIN, destinationAccountId=TVA, amountMinor="1"
    )
    assert result == {"error": "read_active_account_first"}


RULE_ARGUMENTS = {
    "name": "Taxes",
    "earmarkId": EARMARK,
    "allocation": {"type": "percentage", "basisPoints": 2000},
}


def earmark_session(*, allow_proposals=True, merchant=MERCHANT, archived_at=None):
    page = {
        "items": [
            {
                "id": EARMARK,
                "merchantId": merchant,
                "walletId": MAIN,
                "name": "Taxes",
                "amountMinor": "100",
                "targetAmountMinor": None,
                "archivedAt": archived_at,
                "createdAt": TIME,
                "updatedAt": TIME,
            }
        ],
        "nextCursor": None,
    }
    return ToolSession(
        api=FakeAPI({"list_earmarks": page}),
        search=None,
        scope=SCOPE,
        locale="en",
        allow_money_rule_proposals=allow_proposals,
    )


async def test_rule_proposal_uses_the_wallet_from_current_earmark_evidence():
    s = earmark_session()
    assert await run(s, "propose_money_rule", **RULE_ARGUMENTS) == {
        "error": "read_active_earmark_first"
    }
    await run(s, "list_earmarks")
    result = await run(s, "propose_money_rule", **RULE_ARGUMENTS)
    assert result == {
        "executed": False,
        "proposal": {
            "type": "money_rule_proposal",
            "requiresConfirmation": True,
            "definition": {
                "name": "Taxes",
                "trigger": {"type": "payment.succeeded", "walletId": MAIN},
                "action": {
                    "type": "set_earmark",
                    "earmarkId": EARMARK,
                    "allocation": RULE_ARGUMENTS["allocation"],
                },
                "dailyAmountCapMinor": None,
            },
        },
    }
    assert await run(s, "propose_money_rule", **RULE_ARGUMENTS) == result
    assert len(s.actions) == 1


@pytest.mark.parametrize(
    ("merchant", "archived_at"),
    [(OTHER_MERCHANT, None), (MERCHANT, TIME)],
)
async def test_rule_proposal_rejects_foreign_and_archived_earmark_evidence(
    merchant, archived_at
):
    s = earmark_session(merchant=merchant, archived_at=archived_at)
    result = await run(s, "list_earmarks")
    if merchant != MERCHANT:
        assert result == {"error": "invalid_response"}
    assert await run(s, "propose_money_rule", **RULE_ARGUMENTS) == {
        "error": "read_active_earmark_first"
    }
    assert s.actions == []


async def test_rule_proposal_requires_a_saved_chat_run():
    s = earmark_session(allow_proposals=False)
    await run(s, "list_earmarks")
    assert await run(s, "propose_money_rule", **RULE_ARGUMENTS) == {
        "error": "unknown_tool"
    }
    assert "propose_money_rule" not in {
        tool["function"]["name"] for tool in tool_definitions(search_enabled=False)
    }
    assert s.actions == []

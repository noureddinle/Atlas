from dataclasses import dataclass
from typing import cast

from openai.types.chat import ChatCompletionToolParam
from pydantic import BaseModel

from src.chat.records import (
    Accounts,
    Page,
    Payment,
    PaymentResult,
    Payout,
    PayoutQuote,
    PayoutResult,
    Recipients,
    Settlement,
    SettlementResult,
    Wallet,
    WalletBalance,
)

from .arguments import (
    NoArguments,
    PageArguments,
    PaymentArguments,
    PayoutArguments,
    PayoutProposalArguments,
    PayoutQuoteArguments,
    RefundArguments,
    SearchArguments,
    SettlementArguments,
    TransferProposalArguments,
    WalletArguments,
)


@dataclass(frozen=True)
class ReadTool:
    description: str
    arguments: type[BaseModel]
    result: type[BaseModel]

READ_TOOLS: dict[str, ReadTool] = {
    "list_accounts": ReadTool(
        "List the Main account and pots with status and available/reserved balances in integer centimes.",
        NoArguments,
        Accounts,
    ),
    "list_recipients": ReadTool(
        "List saved payout recipients and whether each is confirmed and active. Contains no bank details.",
        NoArguments,
        Recipients,
    ),
    "quote_payout": ReadTool(
        "Get the server-computed fee and total for a payout of an amount from one account. Moves no money.",
        PayoutQuoteArguments,
        PayoutQuote,
    ),
    "list_wallets": ReadTool(
        "List wallets for the authorized merchant.",
        PageArguments,
        Page[Wallet],
    ),
    "get_wallet_balance": ReadTool(
        "Read pending, available and reserved wallet balances in integer centimes.",
        WalletArguments,
        WalletBalance,
    ),
    "list_payments": ReadTool(
        "List authorized merchant payments, newest first.", PageArguments, Page[Payment]
    ),
    "get_payment": ReadTool(
        "Read a payment, including status and refundable amount inputs.",
        PaymentArguments,
        PaymentResult,
    ),
    "list_payouts": ReadTool(
        "List authorized merchant payouts, newest first.", PageArguments, Page[Payout]
    ),
    "get_payout": ReadTool(
        "Read one authorized merchant payout.", PayoutArguments, PayoutResult
    ),
    "list_settlements": ReadTool(
        "List authorized merchant settlements, newest first.",
        PageArguments,
        Page[Settlement],
    ),
    "get_settlement": ReadTool(
        "Read one authorized merchant settlement.",
        SettlementArguments,
        SettlementResult,
    ),
}

LOCAL_TOOLS: dict[str, tuple[str, type[BaseModel]]] = {
    "search_public_information": (
        "Search official public information for one supported topic. Never sends merchant or conversation data to search.",
        SearchArguments,
    ),
    "propose_refund": (
        "Prepare a confirmation card only. Requires a payment read in this turn and an explicit user refund request. Executes nothing.",
        RefundArguments,
    ),
    "propose_payout": (
        "Prepare a confirmation card only. Requires list_accounts, list_recipients and a quote_payout for the same account and amount in this turn, plus an explicit user payout request. Executes nothing.",
        PayoutProposalArguments,
    ),
    "propose_transfer": (
        "Prepare a confirmation card to move money between the merchant's own accounts (Main and pots). Requires list_accounts in this turn and an explicit user request. Executes nothing.",
        TransferProposalArguments,
    ),
}


def tool_definitions(*, search_enabled: bool) -> list[ChatCompletionToolParam]:
    definitions: list[ChatCompletionToolParam] = []
    entries = [
        (name, tool.description, tool.arguments) for name, tool in READ_TOOLS.items()
    ]
    entries.extend(
        (name, description, arguments)
        for name, (description, arguments) in LOCAL_TOOLS.items()
    )
    for name, description, arguments in entries:
        if name == "search_public_information" and not search_enabled:
            continue
        definitions.append(
            cast(
                ChatCompletionToolParam,
                {
                    "type": "function",
                    "function": {
                        "name": name,
                        "description": description,
                        "parameters": arguments.model_json_schema(),
                    },
                },
            )
        )
    return definitions
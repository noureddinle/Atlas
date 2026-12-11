from dataclasses import dataclass
from typing import cast

from openai.types.chat import ChatCompletionToolParam
from pydantic import BaseModel

from src.chat.records import (
    Account,
    AccountBalanceResult,
    ChatRecipients,
    DocumentSearchResult,
    Earmark,
    Page,
    Payment,
    PaymentResult,
    Payout,
    PayoutQuoteResult,
    PayoutResult,
    Settlement,
    SettlementResult,
    Transfer,
    TransferResult,
    Wallet,
    WalletBalance,
)

from .arguments import (
    AccountArguments,
    AccountListArguments,
    DocumentSearchArguments,
    MoneyRuleProposalArguments,
    NoArguments,
    PageArguments,
    PaymentArguments,
    PayoutArguments,
    PayoutProposalArguments,
    PayoutQuoteArguments,
    RefundArguments,
    SearchArguments,
    SettlementArguments,
    TransferArguments,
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
        "List the Main account and pots with their status. Balances need get_account_balance.",
        AccountListArguments,
        Page[Account],
    ),
    "get_account_balance": ReadTool(
        "Read one account (Main or pot) and its available, pending and reserved balance in integer centimes.",
        AccountArguments,
        AccountBalanceResult,
    ),
    "list_recipients": ReadTool(
        "List saved payout recipients with display name and status. Contains no bank details.",
        NoArguments,
        ChatRecipients,
    ),
    "list_earmarks": ReadTool(
        "List active earmarks with names, IDs, and the Main account ID for each earmark.",
        PageArguments,
        Page[Earmark],
    ),
    "quote_payout": ReadTool(
        "Get the server-computed fee, total and amount free to pay out for a payout of an amount from one account to one recipient. Moves no money.",
        PayoutQuoteArguments,
        PayoutQuoteResult,
    ),
    "list_transfers": ReadTool(
        "List transfers between the merchant's own accounts, newest first.",
        PageArguments,
        Page[Transfer],
    ),
    "get_transfer": ReadTool(
        "Read one transfer between the merchant's own accounts.",
        TransferArguments,
        TransferResult,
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
    "search_documents": ReadTool(
        "Find excerpts in the merchant's indexed documents using short keywords.",
        DocumentSearchArguments,
        DocumentSearchResult,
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
        "Prepare a confirmation card only. Requires the source account (list_accounts or get_account_balance), an active recipient (list_recipients) and a quote_payout for the same account, recipient and amount in this turn, plus an explicit user payout request. Executes nothing.",
        PayoutProposalArguments,
    ),
    "propose_transfer": (
        "Prepare a confirmation card to move money between the merchant's own accounts (Main and pots). Requires both accounts read and get_account_balance for the source in this turn, plus an explicit user request. Executes nothing.",
        TransferProposalArguments,
    ),
    "propose_money_rule": (
        "Prepare a card to add a fixed amount or percentage to an existing earmark "
        "when a payment succeeds. Requires an explicit rule request and an earmark "
        "read with list_earmarks in this turn. Creates no rule until user approval.",
        MoneyRuleProposalArguments,
    ),
}


def tool_definitions(
    *, search_enabled: bool, allow_money_rule_proposals: bool = False
) -> list[ChatCompletionToolParam]:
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
        if name == "propose_money_rule" and not allow_money_rule_proposals:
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

import json
from typing import Any, cast

from pydantic import BaseModel, ValidationError

from src.chat.client import MerchantAPIClient
from src.chat.contracts import (
    Action,
    ChatScope,
    Citation,
    Locale,
    PayoutProposal,
    RefundProposal,
    TransferProposal,
)
from src.chat.errors import ToolFailure
from src.chat.records import (
    Account,
    Accounts,
    MerchantRecord,
    Page,
    Payment,
    PaymentResult,
    PayoutQuote,
    PayoutResult,
    Recipients,
    SettlementResult,
    WalletBalance,
)
from src.chat.search import PublicSearchClient

from .arguments import (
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
from .tools import READ_TOOLS

class ToolSession:
    """Evidence and proposed cards belong to one turn, never to a shared client."""

    def __init__(
        self,
        *,
        api: MerchantAPIClient,
        search: PublicSearchClient | None,
        scope: ChatScope,
        locale: Locale,
    ) -> None:
        self._api = api
        self._search = search
        self._scope = scope
        self._locale = locale
        self._payments: dict[str, Payment] = {}
        self._balances: dict[str, WalletBalance] = {}
        self._accounts: dict[str, Account] = {}
        self._recipients: set[str] = set()
        self._quotes: dict[tuple[str, str], PayoutQuote] = {}
        self._actions: list[Action] = []
        self._citations: list[Citation] = []

    @property
    def actions(self) -> list[Action]:
        return list(self._actions)

    @property
    def citations(self) -> list[Citation]:
        return list(self._citations)

    async def execute(self, name: str, raw_arguments: str) -> dict[str, Any]:
        if len(raw_arguments) > 8192:
            return {"error": "invalid_arguments"}
        try:
            arguments = json.loads(raw_arguments)
            if name in READ_TOOLS:
                tool = READ_TOOLS[name]
                parsed = tool.arguments.model_validate(arguments)
                result = await self._api.call(
                    scope=self._scope,
                    name=name,
                    arguments=parsed,
                    result_type=tool.result,
                )
                self._remember(parsed, result)
                return result.model_dump(mode="json")
            if name == "search_public_information" and self._search is not None:
                parsed_search = SearchArguments.model_validate(arguments)
                hits = await self._search.search(
                    topic=parsed_search.topic, locale=self._locale
                )
                sources = []
                for hit in hits:
                    if hit.citation not in self._citations:
                        if len(self._citations) == 20:
                            break
                        self._citations.append(hit.citation)
                    sources.append(
                        {
                            "source": self._citations.index(hit.citation) + 1,
                            **hit.citation.model_dump(),
                            "excerpt": hit.excerpt,
                        }
                    )
                return {"sources": sources, "evidence": "search_result_excerpts"}
            if name == "propose_refund":
                parsed_refund = RefundArguments.model_validate(arguments)
                payment = self._payments.get(parsed_refund.paymentId.lower())
                if payment is None or payment.status not in (
                    "succeeded",
                    "partially_refunded",
                ):
                    raise ToolFailure("read_refundable_payment_first")
                if int(parsed_refund.amountMinor) > int(payment.amountMinor) - int(
                    payment.amountRefundedMinor
                ):
                    raise ToolFailure("amount_exceeds_refundable_balance")
                action = RefundProposal(**parsed_refund.model_dump())
                return self._add_action(action)
            if name == "propose_payout":
                parsed_payout = PayoutProposalArguments.model_validate(arguments)
                source = self._active_account(parsed_payout.sourceAccountId)
                if parsed_payout.recipientId.lower() not in self._recipients:
                    raise ToolFailure("read_active_recipient_first")
                quote = self._quotes.get(
                    (parsed_payout.sourceAccountId.lower(), parsed_payout.amountMinor)
                )
                if quote is None:
                    raise ToolFailure("quote_payout_first")
                if int(quote.totalMinor) > int(source.balance.availableMinor):
                    raise ToolFailure("amount_and_fee_exceed_available_balance")
                action = PayoutProposal(**parsed_payout.model_dump())
                return self._add_action(action)
            if name == "propose_transfer":
                parsed_transfer = TransferProposalArguments.model_validate(arguments)
                source = self._active_account(parsed_transfer.sourceAccountId)
                self._active_account(parsed_transfer.destinationAccountId)
                if (
                    parsed_transfer.sourceAccountId.lower()
                    == parsed_transfer.destinationAccountId.lower()
                ):
                    raise ToolFailure("same_source_and_destination")
                if int(parsed_transfer.amountMinor) > int(
                    source.balance.availableMinor
                ):
                    raise ToolFailure("amount_exceeds_available_balance")
                action = TransferProposal(**parsed_transfer.model_dump())
                return self._add_action(action)
            return {"error": "unknown_tool"}
        except (ValidationError, ValueError, RecursionError):
            return {"error": "invalid_arguments"}
        except ToolFailure as error:
            return {"error": error.code}

    def _remember(self, arguments: BaseModel, result: BaseModel) -> None:
        records: list[MerchantRecord] = []
        if isinstance(result, Page):
            records.extend(result.items)
        elif isinstance(result, WalletBalance):
            records.append(result.wallet)
            if (
                result.wallet.id.lower()
                != cast(WalletArguments, arguments).walletId.lower()
            ):
                raise ToolFailure("invalid_response")
        elif isinstance(result, PaymentResult):
            records.append(result.payment)
            if (
                result.payment.id.lower()
                != cast(PaymentArguments, arguments).paymentId.lower()
            ):
                raise ToolFailure("invalid_response")
        elif isinstance(result, PayoutResult):
            records.append(result.payout)
            if (
                result.payout.id.lower()
                != cast(PayoutArguments, arguments).payoutId.lower()
            ):
                raise ToolFailure("invalid_response")
        elif isinstance(result, SettlementResult):
            records.append(result.settlement)
            if (
                result.settlement.id.lower()
                != cast(SettlementArguments, arguments).settlementId.lower()
            ):
                raise ToolFailure("invalid_response")
        elif isinstance(result, (Accounts, Recipients, PayoutQuote)):
            if result.merchantId.lower() != self._scope.merchant_id.lower():
                raise ToolFailure("invalid_response")
            if isinstance(result, Accounts):
                records.extend(result.items)
        for record in records:
            if record.merchantId.lower() != self._scope.merchant_id.lower():
                raise ToolFailure("invalid_response")
        if isinstance(result, PaymentResult):
            self._payments[result.payment.id.lower()] = result.payment
        if isinstance(result, WalletBalance):
            self._balances[result.wallet.id.lower()] = result
        if isinstance(result, Accounts):
            self._accounts = {item.id.lower(): item for item in result.items}
        if isinstance(result, Recipients):
            self._recipients = {
                item.recipientId.lower() for item in result.items if item.active
            }
        if isinstance(result, PayoutQuote):
            quote_arguments = cast(PayoutQuoteArguments, arguments)
            if (
                result.sourceAccountId.lower()
                != quote_arguments.sourceAccountId.lower()
                or result.amountMinor != quote_arguments.amountMinor
                or int(result.totalMinor)
                != int(result.amountMinor) + int(result.feeMinor)
            ):
                raise ToolFailure("invalid_response")
            self._quotes[(result.sourceAccountId.lower(), result.amountMinor)] = result

    def _active_account(self, account_id: str) -> Account:
        account = self._accounts.get(account_id.lower())
        if account is None or account.status != "active":
            raise ToolFailure("read_active_account_first")
        return account

    def _add_action(self, action: Action) -> dict[str, Any]:
        if action not in self._actions:
            if len(self._actions) == 5:
                raise ToolFailure("proposal_limit_reached")
            self._actions.append(action)
        return {"proposal": action.model_dump(mode="json"), "executed": False}
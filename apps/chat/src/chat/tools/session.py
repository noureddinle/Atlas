import json
from typing import Any, cast

from pydantic import BaseModel, ValidationError

from src.chat.client import MerchantAPIClient
from src.chat.contracts import (
    Action,
    ChatScope,
    Citation,
    Locale,
    MoneyRuleProposal,
    PaymentEarmarkRuleDefinition,
    PaymentSucceededTrigger,
    PayoutProposal,
    RefundProposal,
    SetEarmarkRuleAction,
    TransferProposal,
)
from src.chat.errors import ToolFailure
from src.chat.records import (
    Account,
    AccountBalance,
    AccountBalanceResult,
    ChatRecipients,
    Earmark,
    MerchantRecord,
    Page,
    Payment,
    PaymentResult,
    PayoutQuote,
    PayoutQuoteResult,
    PayoutResult,
    SettlementResult,
    TransferResult,
    WalletBalance,
)
from src.chat.search import PublicSearchClient

from .arguments import (
    AccountArguments,
    MoneyRuleProposalArguments,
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
from .tools import READ_TOOLS

QuoteKey = tuple[str, str, str]  # (source account, recipient, amount)


class ToolSession:
    """Evidence and proposed cards belong to one turn, never to a shared client."""

    def __init__(
        self,
        *,
        api: MerchantAPIClient,
        search: PublicSearchClient | None,
        scope: ChatScope,
        locale: Locale,
        allow_money_rule_proposals: bool = False,
    ) -> None:
        self._api = api
        self._search = search
        self._scope = scope
        self._locale = locale
        self._allow_money_rule_proposals = allow_money_rule_proposals
        self._payments: dict[str, Payment] = {}
        self._balances: dict[str, WalletBalance] = {}
        self._accounts: dict[str, Account] = {}
        self._earmarks: dict[str, Earmark] = {}
        self._account_balances: dict[str, AccountBalance] = {}
        self._recipients: set[str] = set()
        self._quotes: dict[QuoteKey, PayoutQuote] = {}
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
                return result.model_dump(mode="json", by_alias=True)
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
                self._active_account(parsed_payout.sourceAccountId)
                if parsed_payout.recipientId.lower() not in self._recipients:
                    raise ToolFailure("read_active_recipient_first")
                quote = self._quotes.get(
                    (
                        parsed_payout.sourceAccountId.lower(),
                        parsed_payout.recipientId.lower(),
                        parsed_payout.amountMinor,
                    )
                )
                if quote is None:
                    raise ToolFailure("quote_payout_first")
                # The quote is the server's own answer: fee included, earmarks applied.
                if int(quote.totalMinor) > int(quote.freeToPayOutMinor):
                    raise ToolFailure("amount_and_fee_exceed_free_to_pay_out")
                action = PayoutProposal(**parsed_payout.model_dump())
                return self._add_action(action)
            if name == "propose_transfer":
                parsed_transfer = TransferProposalArguments.model_validate(arguments)
                source = self._active_account(parsed_transfer.sourceAccountId)
                destination = self._active_account(parsed_transfer.destinationAccountId)
                if source.id.lower() == destination.id.lower():
                    raise ToolFailure("same_source_and_destination")
                if source.mainAccountId.lower() != destination.mainAccountId.lower():
                    raise ToolFailure("accounts_not_under_same_main_account")
                balance = self._account_balances.get(source.id.lower())
                if balance is None:
                    raise ToolFailure("read_source_account_balance_first")
                if int(parsed_transfer.amountMinor) > int(balance.availableMinor):
                    raise ToolFailure("amount_exceeds_available_balance")
                action = TransferProposal(**parsed_transfer.model_dump())
                return self._add_action(action)
            if name == "propose_money_rule" and self._allow_money_rule_proposals:
                parsed_rule = MoneyRuleProposalArguments.model_validate(arguments)
                earmark = self._earmarks.get(parsed_rule.earmarkId.lower())
                if earmark is None:
                    raise ToolFailure("read_active_earmark_first")
                return self._add_action(
                    MoneyRuleProposal(
                        definition=PaymentEarmarkRuleDefinition(
                            name=parsed_rule.name,
                            trigger=PaymentSucceededTrigger(
                                walletId=earmark.walletId,
                                minimumAmountMinor=parsed_rule.minimumAmountMinor,
                            ),
                            action=SetEarmarkRuleAction(
                                earmarkId=earmark.id,
                                allocation=parsed_rule.allocation,
                            ),
                            dailyAmountCapMinor=parsed_rule.dailyAmountCapMinor,
                        ),
                    )
                )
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
            self._require_same_id(result.wallet.id, cast(WalletArguments, arguments).walletId)
        elif isinstance(result, PaymentResult):
            records.append(result.payment)
            self._require_same_id(result.payment.id, cast(PaymentArguments, arguments).paymentId)
        elif isinstance(result, PayoutResult):
            records.append(result.payout)
            self._require_same_id(result.payout.id, cast(PayoutArguments, arguments).payoutId)
        elif isinstance(result, SettlementResult):
            records.append(result.settlement)
            self._require_same_id(
                result.settlement.id, cast(SettlementArguments, arguments).settlementId
            )
        elif isinstance(result, AccountBalanceResult):
            records.append(result.account)
            self._require_same_id(result.account.id, cast(AccountArguments, arguments).accountId)
        elif isinstance(result, TransferResult):
            records.append(result.transfer)
            self._require_same_id(
                result.transfer.id, cast(TransferArguments, arguments).transferId
            )
        elif isinstance(result, ChatRecipients):
            if result.merchantId.lower() != self._scope.merchant_id.lower():
                raise ToolFailure("invalid_response")
            records.extend(result.items)
        elif isinstance(result, PayoutQuoteResult):
            quote_arguments = cast(PayoutQuoteArguments, arguments)
            quote = result.quote
            if quote.amountMinor != quote_arguments.amountMinor or int(
                quote.totalMinor
            ) != int(quote.amountMinor) + int(quote.feeMinor):
                raise ToolFailure("invalid_response")

        for record in records:
            if record.merchantId.lower() != self._scope.merchant_id.lower():
                raise ToolFailure("invalid_response")

        # Only now, with every check passed, does the result become evidence.
        if isinstance(result, PaymentResult):
            self._payments[result.payment.id.lower()] = result.payment
        if isinstance(result, WalletBalance):
            self._balances[result.wallet.id.lower()] = result
        if isinstance(result, Page):
            for item in result.items:
                if isinstance(item, Account):
                    self._accounts[item.id.lower()] = item
                if isinstance(item, Earmark) and item.archivedAt is None:
                    self._earmarks[item.id.lower()] = item
        if isinstance(result, AccountBalanceResult):
            self._accounts[result.account.id.lower()] = result.account
            self._account_balances[result.account.id.lower()] = result.balance
        if isinstance(result, ChatRecipients):
            self._recipients = {
                item.id.lower() for item in result.items if item.status == "active"
            }
        if isinstance(result, PayoutQuoteResult):
            quote_arguments = cast(PayoutQuoteArguments, arguments)
            self._quotes[
                (
                    quote_arguments.sourceAccountId.lower(),
                    quote_arguments.recipientId.lower(),
                    quote_arguments.amountMinor,
                )
            ] = result.quote

    @staticmethod
    def _require_same_id(returned: str, requested: str) -> None:
        if returned.lower() != requested.lower():
            raise ToolFailure("invalid_response")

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

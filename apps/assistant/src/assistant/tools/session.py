import json
from typing import Any, cast

from pydantic import BaseModel, ValidationError

from src.assistant.client import MerchantAPIClient
from src.assistant.contracts import (
    Action,
    AssistantScope,
    Citation,
    Locale,
    PayoutProposal,
    RefundProposal,
)
from src.assistant.errors import ToolFailure
from src.assistant.records import (
    MerchantRecord,
    Page,
    Payment,
    PaymentResult,
    PayoutDestinations,
    PayoutResult,
    SettlementResult,
    WalletBalance,
)
from src.assistant.search import PublicSearchClient

from .arguments import (
    PaymentArguments,
    PayoutArguments,
    PayoutProposalArguments,
    RefundArguments,
    SearchArguments,
    SettlementArguments,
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
        scope: AssistantScope,
        locale: Locale,
    ) -> None:
        self._api = api
        self._search = search
        self._scope = scope
        self._locale = locale
        self._payments: dict[str, Payment] = {}
        self._balances: dict[str, WalletBalance] = {}
        self._destinations: set[str] = set()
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
                balance = self._balances.get(parsed_payout.walletId.lower())
                if balance is None or balance.wallet.status != "active":
                    raise ToolFailure("read_active_wallet_balance_first")
                if parsed_payout.bankAccountId.lower() not in self._destinations:
                    raise ToolFailure("read_verified_payout_destination_first")
                if int(parsed_payout.amountMinor) > int(balance.balance.availableMinor):
                    raise ToolFailure("amount_exceeds_available_balance")
                action = PayoutProposal(**parsed_payout.model_dump())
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
        for record in records:
            if (
                record.merchantId.lower() != self._scope.merchant_id.lower()
                or record.mode != self._scope.mode
            ):
                raise ToolFailure("invalid_response")
        if isinstance(result, PaymentResult):
            self._payments[result.payment.id.lower()] = result.payment
        if isinstance(result, WalletBalance):
            self._balances[result.wallet.id.lower()] = result
        if isinstance(result, PayoutDestinations):
            if (
                result.merchantId.lower() != self._scope.merchant_id.lower()
                or result.mode != self._scope.mode
            ):
                raise ToolFailure("invalid_response")
            self._destinations = {
                item.bankAccountId.lower() for item in result.items if item.verified
            }

    def _add_action(self, action: Action) -> dict[str, Any]:
        if action not in self._actions:
            if len(self._actions) == 5:
                raise ToolFailure("proposal_limit_reached")
            self._actions.append(action)
        return {"proposal": action.model_dump(mode="json"), "executed": False}

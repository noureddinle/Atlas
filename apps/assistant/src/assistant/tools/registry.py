from dataclasses import dataclass
from typing import cast

from openai.types.chat import ChatCompletionToolParam
from pydantic import BaseModel

from src.assistant.records import (
    Page,
    Payment,
    PaymentResult,
    Payout,
    PayoutDestinations,
    PayoutResult,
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
    RefundArguments,
    SearchArguments,
    SettlementArguments,
    WalletArguments,
)
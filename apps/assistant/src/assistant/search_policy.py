from collections.abc import Mapping
from types import MappingProxyType
from typing import Literal

from src.assistant.contracts import Locale


PublicTopic = Literal[
    "payment_security",
    "refunds",
    "payouts",
    "settlements",
    "merchant_verification",
]


PUBLIC_QUERIES: Mapping[PublicTopic, str] = MappingProxyType(
    {
        "payment_security": (
            "site:pcisecuritystandards.org merchant hosted "
            "payment page card security"
        ),
        "refunds": (
            "site:cmi.co.ma remboursement paiement carte commerçant"
        ),
        "payouts": (
            "site:cmi.co.ma commerçant versement paiement"
        ),
        "settlements": (
            "site:cmi.co.ma commerçant règlement transactions"
        ),
        "merchant_verification": (
            "site:bankalmaghrib.ma identification client "
            "établissement paiement Maroc"
        ),
    }
)

OFFICIAL_DOMAINS: tuple[str, ...] = (
    "pcisecuritystandards.org",
    "cmi.co.ma",
    "bankalmaghrib.ma",
    "bkam.ma",
)


def search_language(locale: Locale) -> Literal["fr", "ar", "en"]:
    return "ar" if locale == "ary" else locale


def is_official_host(host: str) -> bool:
    normalized = host.lower()

    return any(
        normalized == domain or normalized.endswith(f".{domain}")
        for domain in OFFICIAL_DOMAINS
    )
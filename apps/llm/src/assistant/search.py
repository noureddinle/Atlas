import html
import re
from dataclasses import dataclass
from typing import Literal

import httpx
from pydantic import ValidationError

from src.assistant.contracts import Citation, Locale
from src.assistant.errors import ToolFailure
from src.assistant.http import read_json


PublicTopic = Literal[
    "payment_security",
    "refunds",
    "payouts",
    "settlements",
    "merchant_verification",
]

# The search provider receives only these fixed public queries and a locale.
# Model-generated text and merchant/conversation data never enter a query.
PUBLIC_QUERIES: dict[PublicTopic, str] = {
    "payment_security": "site:pcisecuritystandards.org merchant hosted payment page card security",
    "refunds": "site:cmi.co.ma remboursement paiement carte commerçant",
    "payouts": "site:cmi.co.ma commerçant versement paiement",
    "settlements": "site:cmi.co.ma commerçant règlement transactions",
    "merchant_verification": "site:bankalmaghrib.ma identification client établissement paiement Maroc",
}
OFFICIAL_DOMAINS = (
    "pcisecuritystandards.org",
    "cmi.co.ma",
    "bankalmaghrib.ma",
    "bkam.ma",
)


@dataclass(frozen=True)
class SearchHit:
    citation: Citation
    excerpt: str


def _plain_text(value: str, limit: int) -> str:
    return html.unescape(re.sub(r"<[^>]*>", "", value)).strip()[:limit]


class PublicSearchClient:
    def __init__(self, *, client: httpx.AsyncClient) -> None:
        self._client = client

    async def search(self, *, topic: PublicTopic, locale: Locale) -> list[SearchHit]:
        try:
            async with self._client.stream(
                "GET",
                "search",
                params={
                    "q": PUBLIC_QUERIES[topic],
                    "format": "json",
                    "language": "ar" if locale == "ary" else locale,
                    "safesearch": "2",
                },
            ) as response:
                if response.status_code != 200:
                    raise ToolFailure("search_unavailable")
                data = await read_json(response)
        except httpx.HTTPError:
            raise ToolFailure("search_unavailable") from None

        if not isinstance(data, dict) or not isinstance(data.get("results"), list):
            raise ToolFailure("invalid_response")

        from urllib.parse import urlsplit

        hits: list[SearchHit] = []
        seen: set[str] = set()
        for item in data["results"]:
            if not isinstance(item, dict):
                continue
            title, url, content = (
                item.get("title"),
                item.get("url"),
                item.get("content"),
            )
            if not all(isinstance(value, str) for value in (title, url, content)):
                continue
            try:
                citation = Citation(title=_plain_text(title, 300), url=url)
                host = urlsplit(citation.url).hostname or ""
            except (ValueError, ValidationError):
                continue
            if not any(
                host == domain or host.endswith("." + domain)
                for domain in OFFICIAL_DOMAINS
            ):
                continue
            if url in seen:
                continue
            seen.add(url)
            hits.append(
                SearchHit(citation=citation, excerpt=_plain_text(content, 1800))
            )
            if len(hits) == 5:
                break
        return hits

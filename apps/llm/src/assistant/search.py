import html
import re
from dataclasses import dataclass
from urllib.parse import urlsplit

from src.assistant.contracts import Citation, Locale
from src.assistant.search_policy import (
    OFFICIAL_DOMAINS,
    PUBLIC_QUERIES,
    PublicTopic,
    is_official_host,
    search_language,
)
from src.assistant.tavily import TavilyClient


__all__ = ["PublicSearchClient", "PublicTopic", "SearchHit"]


@dataclass(frozen=True)
class SearchHit:
    citation: Citation
    excerpt: str


def _plain_text(value: str, *, limit: int) -> str:
    text = html.unescape(value)
    text = re.sub(r"<[^>]*>", " ", text)
    return " ".join(text.split())[:limit].rstrip()


class PublicSearchClient:
    def __init__(self, *, tavily: TavilyClient) -> None:
        self._tavily = tavily

    async def search(
        self,
        *,
        topic: PublicTopic,
        locale: Locale,
    ) -> list[SearchHit]:
        results = await self._tavily.search(
            query=PUBLIC_QUERIES[topic],
            language=search_language(locale),
            domains=OFFICIAL_DOMAINS,
        )

        hits: list[SearchHit] = []
        seen: set[str] = set()

        for result in results:
            title = _plain_text(result.title, limit=300)
            excerpt = _plain_text(result.content, limit=1800)

            if not title or not excerpt:
                continue

            try:
                citation = Citation(title=title, url=result.url)
                host = urlsplit(citation.url).hostname or ""
            except ValueError:
                continue

            if not is_official_host(host):
                continue

            if citation.url in seen:
                continue

            seen.add(citation.url)
            hits.append(
                SearchHit(
                    citation=citation,
                    excerpt=excerpt,
                )
            )

        return hits
from dataclasses import dataclass
from typing import Literal

import httpx
from pydantic import SecretStr

from src.assistant.errors import ToolFailure
from src.assistant.http import read_json


_SEARCH_URL = "https://api.tavily.com/search"


@dataclass(frozen=True, slots=True)
class TavilySearchResult:
    title: str
    url: str
    content: str


class TavilyClient:
    def __init__(
        self,
        *,
        client: httpx.AsyncClient,
        api_key: SecretStr,
        max_results: int = 5,
        search_depth: Literal["basic", "advanced"] = "basic",
    ) -> None:
        self._client = client
        self._api_key = api_key
        self._max_results = max_results
        self._search_depth = search_depth

    async def search(
        self,
        *,
        query: str,
        language: Literal["fr", "ar", "en"],
        domains: tuple[str, ...],
    ) -> list[TavilySearchResult]:
        try:
            async with self._client.stream(
                "POST",
                _SEARCH_URL,
                headers={
                    "Authorization": (
                        f"Bearer {self._api_key.get_secret_value()}"
                    ),
                },
                json={
                    "query": query,
                    "topic": "general",
                    "language": language,
                    "max_results": self._max_results,
                    "search_depth": self._search_depth,
                    "include_domains": list(domains),
                    "include_domains_mode": "restrict",
                    "include_answer": False,
                    "include_raw_content": False,
                    "include_images": False,
                    "auto_parameters": False,
                },
                follow_redirects=False,
            ) as response:
                if response.status_code != 200:
                    raise ToolFailure("search_unavailable")

                payload = await read_json(response)
        except httpx.HTTPError:
            raise ToolFailure("search_unavailable") from None

        if not isinstance(payload, dict):
            raise ToolFailure("invalid_response")

        results = payload.get("results")
        if not isinstance(results, list):
            raise ToolFailure("invalid_response")

        parsed: list[TavilySearchResult] = []

        for item in results[: self._max_results]:
            if not isinstance(item, dict):
                continue

            title = item.get("title")
            url = item.get("url")
            content = item.get("content")

            if (
                not isinstance(title, str)
                or not isinstance(url, str)
                or not isinstance(content, str)
            ):
                continue

            parsed.append(
                TavilySearchResult(
                    title=title,
                    url=url,
                    content=content,
                )
            )

        return parsed
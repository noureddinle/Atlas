from collections.abc import Iterator
from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class DocumentChunk:
    page: int
    start: int
    end: int
    text: str


def chunk_page(
    page: int, text: str, *, max_chars: int = 1_200
) -> Iterator[DocumentChunk]:
    if page < 1 or max_chars < 1:
        raise ValueError("Page number and chunk size must be positive.")

    start = 0
    while start < len(text):
        end = min(start + max_chars, len(text))
        if end < len(text):
            midpoint = start + max_chars // 2
            boundary = text.rfind("\n", midpoint, end)
            if boundary == -1:
                boundary = text.rfind(" ", midpoint, end)
            if boundary != -1:
                end = boundary + 1

        excerpt = text[start:end]
        if excerpt.strip():
            yield DocumentChunk(page=page, start=start, end=end, text=excerpt)

        start = end
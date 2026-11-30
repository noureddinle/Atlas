from collections.abc import Callable
from dataclasses import dataclass
from time import time

from src.chat.contracts import ChatScope


class VoiceGrantStoreFull(RuntimeError):
    """Raised instead of evicting unexpired grants; callers fail closed."""


@dataclass(frozen=True, slots=True)
class _Entry:
    scope: ChatScope
    expires_at: int


class VoiceGrantStore:
    """Keep read grants on the server. A voice token carries only its jti.

    Each grant can be taken once, so a voice token opens at most one session.
    The store is in-process: it is correct while one service process issues
    tokens and accepts sockets. With several instances, replace it with a
    shared store (for example Redis with GETDEL and a TTL) behind the same
    put/take methods.
    """

    def __init__(
        self,
        *,
        max_entries: int = 10_000,
        clock: Callable[[], float] = time,
    ) -> None:
        if not 1 <= max_entries <= 1_000_000:
            raise ValueError("max_entries must be between 1 and 1,000,000.")
        self._entries: dict[str, _Entry] = {}
        self._max_entries = max_entries
        self._clock = clock

    def put(self, *, jti: str, scope: ChatScope, expires_at: int) -> None:
        self._purge_expired()
        if jti in self._entries:
            raise ValueError("Voice grant identifiers must be unique.")
        if len(self._entries) >= self._max_entries:
            raise VoiceGrantStoreFull()
        self._entries[jti] = _Entry(scope=scope, expires_at=expires_at)

    def take(self, jti: str) -> ChatScope | None:
        entry = self._entries.pop(jti, None)
        if entry is None or entry.expires_at <= self._clock():
            return None
        return entry.scope

    def __len__(self) -> int:
        self._purge_expired()
        return len(self._entries)

    def _purge_expired(self) -> None:
        now = self._clock()
        expired = [jti for jti, entry in self._entries.items() if entry.expires_at <= now]
        for jti in expired:
            del self._entries[jti]
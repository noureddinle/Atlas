import os

import uvicorn

from src.core.logging import configure_logging
from src.voice.audio import MAX_CHUNK_BYTES


def main() -> None:
    configure_logging()
    port = int(os.environ.get("PORT", "8000"))
    if not 1 <= port <= 65535:
        raise ValueError("PORT must be between 1 and 65535.")
    uvicorn.run(
        "src.app:app",
        host="0.0.0.0",
        port=port,
        access_log=False,
        log_config=None,
        ws_max_size=max(MAX_CHUNK_BYTES, 8192),
        timeout_graceful_shutdown=20,
    )


if __name__ == "__main__":
    main()

import json
import logging
import sys
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from datetime import UTC, datetime
from enum import StrEnum
from uuid import UUID


class LogEvent(StrEnum):
    SERVICE_STARTED = "service_started"
    SERVICE_STOPPED = "service_stopped"
    REQUEST_COMPLETED = "request_completed"
    REQUEST_FAILED = "request_failed"
    DOCUMENT_CHECK_COMPLETED = "document_check_completed"
    MODEL_REQUEST_FAILED = "model_request_failed"
    MODEL_RETRY = "model_retry"


_request_id: ContextVar[str | None] = ContextVar(
    "request_id",
    default=None,
)

_TIMING_STAGES = (
    "fetch",
    "quality",
    "extraction",
    "validation",
    "total",
)

_SEVERITIES = {
    logging.DEBUG: "DEBUG",
    logging.INFO: "INFO",
    logging.WARNING: "WARNING",
    logging.ERROR: "ERROR",
    logging.CRITICAL: "CRITICAL",
}


def redact_log_fields(fields: object) -> dict[str, object]:
    """Keep approved numeric metadata and discard every other field."""
    if type(fields) is not dict:
        return {}

    safe: dict[str, object] = {}

    status_code = fields.get("status_code")
    if type(status_code) is int and 100 <= status_code <= 599:
        safe["status_code"] = status_code

    duration_ms = fields.get("duration_ms")
    if type(duration_ms) is int and duration_ms >= 0:
        safe["duration_ms"] = duration_ms

    timings = fields.get("timings_ms")
    if type(timings) is dict:
        safe["timings_ms"] = {
            stage: timings[stage]
            for stage in _TIMING_STAGES
            if type(timings.get(stage)) is int and timings[stage] >= 0
        }

    return safe


@contextmanager
def request_log_context(request_id: str) -> Iterator[None]:
    token = _request_id.set(str(UUID(request_id)))

    try:
        yield
    finally:
        _request_id.reset(token)


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload = {
            "timestamp": datetime.fromtimestamp(
                record.created,
                UTC,
            ).isoformat(),
            "severity": _SEVERITIES.get(record.levelno, "DEFAULT"),
            "event": (
                record.msg.value
                if isinstance(record.msg, LogEvent)
                else "unstructured_log_suppressed"
            ),
            "request_id": _request_id.get(),
            **redact_log_fields(getattr(record, "fields", None)),
        }

        return json.dumps(
            payload,
            ensure_ascii=False,
            allow_nan=False,
        )


def configure_logging(level: int = logging.INFO) -> None:
    handler = logging.StreamHandler(sys.stdout)
    handler.setLevel(level)
    handler.setFormatter(JsonFormatter())

    root = logging.getLogger()
    root.handlers.clear()
    root.addHandler(handler)
    root.setLevel(level)

    # Prevent logging failures from dumping raw records to stderr.
    logging.raiseExceptions = False

    prefixes = ("uvicorn", "httpx", "httpcore", "openai")

    for prefix in prefixes:
        logging.getLogger(prefix)

    for name, logger in tuple(logging.Logger.manager.loggerDict.items()):
        if isinstance(logger, logging.Logger) and any(
            name == prefix or name.startswith(f"{prefix}.")
            for prefix in prefixes
        ):
            logger.handlers.clear()
            logger.propagate = True
            logger.setLevel(logging.NOTSET)

    logging.getLogger("uvicorn.access").disabled = True
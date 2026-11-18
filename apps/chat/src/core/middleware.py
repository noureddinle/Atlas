import logging
from time import perf_counter
from uuid import uuid4

from starlette.datastructures import MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from src.core.logging import LogEvent, request_log_context


logger = logging.getLogger(__name__)


class RequestContextMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(
        self,
        scope: Scope,
        receive: Receive,
        send: Send,
    ) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        request_id = str(uuid4())
        scope.setdefault("state", {})["request_id"] = request_id

        started_at = perf_counter()
        status_code: int | None = None
        response_finished = False
        returned_normally = False

        async def send_with_context(message: Message) -> None:
            nonlocal status_code, response_finished

            if message["type"] == "http.response.start":
                status_code = message["status"]
                headers = MutableHeaders(scope=message)
                headers["X-Request-ID"] = request_id

            await send(message)

            if (
                message["type"] == "http.response.body"
                and not message.get("more_body", False)
            ):
                response_finished = True

        with request_log_context(request_id):
            try:
                await self.app(scope, receive, send_with_context)
                returned_normally = True
            finally:
                failed = (
                    not returned_normally
                    or not response_finished
                    or status_code is None
                    or status_code >= 500
                )

                logger.log(
                    logging.ERROR if failed else logging.INFO,
                    (
                        LogEvent.REQUEST_FAILED
                        if failed
                        else LogEvent.REQUEST_COMPLETED
                    ),
                    extra={
                        "fields": {
                            "status_code": status_code,
                            "duration_ms": int(
                                (perf_counter() - started_at) * 1000
                            ),
                        },
                    },
                )
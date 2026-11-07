from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException


_HTTP_ERRORS = {
    400: ("validation_error", "Invalid request"),
    401: ("unauthorized", "Unauthorized"),
    403: ("forbidden", "Forbidden"),
    404: ("not_found", "Route not found"),
    405: ("method_not_allowed", "Method not allowed"),
    413: ("payload_too_large", "Payload is too large"),
    415: ("unsupported_media_type", "Unsupported media type"),
    422: ("validation_error", "Request validation failed"),
    429: ("rate_limited", "Too many requests"),
    500: ("internal_error", "Internal server error"),
    502: ("upstream_error", "Upstream service failed"),
    503: ("service_unavailable", "Service temporarily unavailable"),
    504: ("upstream_timeout", "Upstream service timed out"),
}


def _error_response(
    request: Request,
    status_code: int,
    code: str,
    message: str,
) -> JSONResponse:
    headers = {"Cache-Control": "no-store"}
    request_id = getattr(request.state, "request_id", None)

    if isinstance(request_id, str):
        headers["X-Request-ID"] = request_id

    return JSONResponse(
        status_code=status_code,
        content={"error": {"code": code, "message": message}},
        headers=headers,
    )


async def http_error_handler(
    request: Request,
    error: HTTPException,
) -> JSONResponse:
    code, message = _HTTP_ERRORS.get(
        error.status_code,
        ("request_error", "Request failed"),
    )
    response = _error_response(
        request,
        error.status_code,
        code,
        message,
    )

    for name, value in (error.headers or {}).items():
        if name.lower() in {"allow", "retry-after", "www-authenticate"}:
            response.headers[name] = value

    return response


async def validation_error_handler(
    request: Request,
    _error: RequestValidationError,
) -> JSONResponse:
    return _error_response(
        request,
        422,
        "validation_error",
        "Request validation failed",
    )


async def unhandled_error_handler(
    request: Request,
    _error: Exception,
) -> JSONResponse:
    return _error_response(
        request,
        500,
        "internal_error",
        "Internal server error",
    )
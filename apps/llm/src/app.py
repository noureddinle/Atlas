from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from starlette.exceptions import HTTPException

from src.api.health import router as health_router
from src.api.assistant import router as assistant_router
from src.api.voice.websocket import router as voice_router
from src.core.errors import (
    http_error_handler,
    unhandled_error_handler,
    validation_error_handler,
)
from src.core.lifespan import lifespan
from src.core.body_limit import RequestBodyLimitMiddleware
from src.core.middleware import RequestContextMiddleware


def create_app() -> FastAPI:
    app = FastAPI(
        title="Merchant assistant",
        lifespan=lifespan,
    )

    app.add_middleware(RequestBodyLimitMiddleware)
    app.add_middleware(RequestContextMiddleware)

    app.add_exception_handler(
        HTTPException,
        http_error_handler,
    )
    app.add_exception_handler(
        RequestValidationError,
        validation_error_handler,
    )
    app.add_exception_handler(
        Exception,
        unhandled_error_handler,
    )

    app.include_router(health_router)
    app.include_router(assistant_router)
    app.include_router(voice_router)

    return app


app = create_app()

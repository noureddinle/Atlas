from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from os import environ

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from openai import AsyncOpenAI, DefaultAsyncHttpxClient
from pydantic import AnyHttpUrl

from src.api.documents import create_documents_router
from src.documents.agent import extract_supplier_invoice
from src.documents.contract import SupplierInvoiceExtraction
from src.documents.pdf import PdfTextReader


def create_app() -> FastAPI:
    internal_secret = environ["INTELLIGENCE_SERVICE_SECRET"]
    model_url = str(AnyHttpUrl(environ["VLLM_BASE_URL"]))
    model = environ["VLLM_MODEL"].strip()
    if not model:
        raise ValueError("VLLM_MODEL must name the served model.")

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
        async with AsyncOpenAI(
            base_url=model_url,
            api_key=environ.get("VLLM_API_KEY") or "self-hosted",
            timeout=30.0,
            max_retries=0,
            http_client=DefaultAsyncHttpxClient(follow_redirects=False, trust_env=False),
        ) as client:
            app.state.model_client = client
            yield

    app = FastAPI(
        title="Atlas intelligence",
        lifespan=lifespan,
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
    )

    async def extract(reader: PdfTextReader) -> SupplierInvoiceExtraction:
        return await extract_supplier_invoice(
            client=app.state.model_client, model=model, reader=reader
        )

    app.include_router(
        create_documents_router(internal_secret=internal_secret, extract=extract)
    )

    @app.get("/health")
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.exception_handler(Exception)
    async def internal_error(_request: Request, _error: Exception) -> JSONResponse:
        return JSONResponse(
            {"error": {"code": "internal_error", "message": "Internal server error."}},
            status_code=500,
            headers={"Cache-Control": "no-store"},
        )

    return app

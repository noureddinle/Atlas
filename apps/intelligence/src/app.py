from collections.abc import AsyncGenerator
from contextlib import AsyncExitStack, asynccontextmanager
from os import environ

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from openai import AsyncOpenAI, DefaultAsyncHttpxClient
from pydantic import AnyHttpUrl

from src.api.documents import create_documents_router
from src.documents.agent import extract_supplier_invoice
from src.documents.contract import SupplierInvoiceExtraction, TextEmbeddingRequest, TextEmbeddingResponse
from src.documents.pdf import PdfTextReader
from src.documents.embeddings import embed_texts


def create_app() -> FastAPI:
    internal_secret = environ["INTELLIGENCE_SERVICE_SECRET"]
    model_url = str(AnyHttpUrl(environ["VLLM_BASE_URL"]))
    model = environ["VLLM_MODEL"].strip()
    if not model:
        raise ValueError("VLLM_MODEL must name the served model.")

    def _model_client(base_url: str, api_key: str | None) -> AsyncOpenAI:
        return AsyncOpenAI(
            base_url=base_url,
            api_key=api_key or "self-hosted",
            timeout=30.0,
            max_retries=0,
            http_client=DefaultAsyncHttpxClient(follow_redirects=False, trust_env=False),
        )

    embedding_url_value = environ.get("INTELLIGENCE_EMBEDDING_BASE_URL")
    embedding_model = environ.get("INTELLIGENCE_EMBEDDING_MODEL", "").strip()
    embedding_api_key = environ.get("INTELLIGENCE_EMBEDDING_API_KEY")
    embedding_url = None

    if embedding_url_value or embedding_model or embedding_api_key:
        if not embedding_url_value or not 1 <= len(embedding_model) <= 256:
            raise ValueError(
                "Configure INTELLIGENCE_EMBEDDING_BASE_URL and "
                "INTELLIGENCE_EMBEDDING_MODEL together."
            )
        embedding_url = str(AnyHttpUrl(embedding_url_value))

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
        async with AsyncExitStack() as stack:
            app.state.model_client = await stack.enter_async_context(
                _model_client(model_url, environ.get("VLLM_API_KEY"))
            )
            if embedding_url is not None:
                app.state.embedding_client = await stack.enter_async_context(
                    _model_client(embedding_url, embedding_api_key)
                )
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

    async def embed(request: TextEmbeddingRequest) -> TextEmbeddingResponse:
        return await embed_texts(
            client=app.state.embedding_client, model=embedding_model, request=request
        )

    app.include_router(
        create_documents_router(
            internal_secret=internal_secret,
            extract=extract,
            embed=embed if embedding_url is not None else None,
        )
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

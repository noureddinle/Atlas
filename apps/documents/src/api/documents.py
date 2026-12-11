import asyncio
import re
from collections.abc import Awaitable, Callable
from dataclasses import asdict
from hmac import compare_digest

from fastapi import APIRouter, Request, Response
from fastapi.responses import JSONResponse
from openai import APIConnectionError, APIError, APIStatusError
from pydantic import ValidationError
from pypdf.errors import PdfReadError

from src.documents.chunking import DocumentChunk, chunk_page
from src.documents.contract import SupplierInvoiceExtraction, TextEmbeddingRequest, TextEmbeddingResponse
from src.documents.pdf import PdfTextReader
from src.documents.ocr import OcrError

_INVOICE_PATH = "/internal/documents/supplier-invoice-extractions"
_INDEX_PATH = "/internal/documents/pdf-index-chunks"
_MAX_PDF_BYTES = 10 * 1024 * 1024
_MAX_PDF_PAGES = 30
_MAX_INDEX_CHUNKS = 512
_SECRET_FORMAT = re.compile(r"[!-~]{32,256}")
_EMBEDDINGS_PATH = "/internal/documents/embeddings"
_MAX_EMBEDDING_BODY_BYTES = 128 * 1024


def _error(status: int, code: str, message: str) -> JSONResponse:
    return JSONResponse(
        {"error": {"code": code, "message": message}},
        status_code=status,
        headers={"Cache-Control": "no-store"},
    )


async def _collect_index_chunks(reader: PdfTextReader) -> list[DocumentChunk] | None:
    chunks: list[DocumentChunk] = []

    for page in range(1, reader.page_count + 1):
        text = await asyncio.to_thread(reader.read_page, page)
        for chunk in chunk_page(page, text):
            if len(chunks) == _MAX_INDEX_CHUNKS:
                return None
            chunks.append(chunk)

    return chunks


def create_documents_router(
    *,
    internal_secret: str,
    extract: Callable[[PdfTextReader], Awaitable[SupplierInvoiceExtraction]],
    embed: Callable[[TextEmbeddingRequest], Awaitable[TextEmbeddingResponse]] | None = None,
) -> APIRouter:
    if not _SECRET_FORMAT.fullmatch(internal_secret):
        raise ValueError("Configure a valid intelligence service secret.")

    router = APIRouter()

    async def read_body(
        request: Request, *, content_type: str, max_bytes: int
    ) -> bytes | JSONResponse:
        secrets = request.headers.getlist("x-internal-secret")
        if (
            len(secrets) != 1
            or not _SECRET_FORMAT.fullmatch(secrets[0])
            or not compare_digest(secrets[0], internal_secret)
        ):
            return _error(401, "unauthorized", "Unauthorized.")

        content_types = request.headers.getlist("content-type")
        if len(content_types) != 1 or content_types[0].strip().lower() != content_type:
            return _error(415, "validation_error", f"Expected {content_type}.")

        body = bytearray()
        async for chunk in request.stream():
            if len(body) + len(chunk) > max_bytes:
                return _error(413, "validation_error", "Request exceeds the upload size limit.")
            body.extend(chunk)

        return bytes(body)

    async def open_pdf(request: Request) -> PdfTextReader | JSONResponse:
        body = await read_body(request, content_type="application/pdf", max_bytes=_MAX_PDF_BYTES)
        if isinstance(body, JSONResponse):
            return body

        try:
            return await asyncio.to_thread(
                PdfTextReader, body, max_bytes=_MAX_PDF_BYTES, max_pages=_MAX_PDF_PAGES
            )
        except ValueError:
            return _error(400, "validation_error", "The PDF is invalid or unsupported.")

    @router.post(_INVOICE_PATH, response_model=SupplierInvoiceExtraction)
    async def extract_supplier_invoice(
        request: Request, response: Response
    ) -> SupplierInvoiceExtraction | JSONResponse:
        reader = await open_pdf(request)
        if isinstance(reader, JSONResponse):
            return reader

        try:
            result = await extract(reader)
        except (APIConnectionError, OcrError, TimeoutError):
            return _error(503, "service_unavailable", "Extraction is temporarily unavailable.")
        except APIStatusError as error:
            if error.status_code == 429 or error.status_code >= 500:
                return _error(503, "service_unavailable", "Extraction is temporarily unavailable.")
            return _error(502, "gateway_error", "The model request failed.")
        except (APIError, RuntimeError, ValueError):
            return _error(502, "gateway_error", "The model did not return a valid draft.")

        response.headers["Cache-Control"] = "no-store"
        return result

    @router.post(_INDEX_PATH)
    async def read_pdf_index_chunks(request: Request) -> JSONResponse:
        reader = await open_pdf(request)
        if isinstance(reader, JSONResponse):
            return reader

        try:
            async with asyncio.timeout(60):
                chunks = await _collect_index_chunks(reader)
        except (OcrError, TimeoutError):
            return _error(503, "service_unavailable", "PDF text is temporarily unavailable.")
        except (PdfReadError, ValueError):
            return _error(400, "validation_error", "The PDF text could not be read.")

        if chunks is None:
            return _error(413, "validation_error", "The PDF exceeds the index chunk limit.")

        return JSONResponse(
            {"pageCount": reader.page_count, "chunks": [asdict(chunk) for chunk in chunks]},
            headers={"Cache-Control": "no-store"},
        )

    @router.post(_EMBEDDINGS_PATH, response_model=TextEmbeddingResponse)
    async def embed_document_texts(
        request: Request, response: Response
    ) -> TextEmbeddingResponse | JSONResponse:
        body = await read_body(
            request, content_type="application/json", max_bytes=_MAX_EMBEDDING_BODY_BYTES
        )
        if isinstance(body, JSONResponse):
            return body

        try:
            payload = TextEmbeddingRequest.model_validate_json(body)
        except ValidationError:
            return _error(400, "validation_error", "Invalid embedding request.")

        if embed is None:
            return _error(503, "service_unavailable", "Embeddings are unavailable.")

        try:
            async with asyncio.timeout(30):
                result = await embed(payload)
        except (APIConnectionError, TimeoutError):
            return _error(503, "service_unavailable", "Embeddings are temporarily unavailable.")
        except APIStatusError as error:
            if error.status_code == 429 or error.status_code >= 500:
                return _error(503, "service_unavailable", "Embeddings are temporarily unavailable.")
            return _error(502, "gateway_error", "The embedding request failed.")
        except (APIError, ValueError):
            return _error(502, "gateway_error", "The model did not return valid embeddings.")

        response.headers["Cache-Control"] = "no-store"
        return result

    return router
import asyncio
import re
from collections.abc import Awaitable, Callable
from dataclasses import asdict
from hmac import compare_digest

from fastapi import APIRouter, Request, Response
from fastapi.responses import JSONResponse
from openai import APIConnectionError, APIError, APIStatusError
from pypdf.errors import PdfReadError

from src.documents.chunking import DocumentChunk, chunk_page
from src.documents.contract import SupplierInvoiceExtraction
from src.documents.pdf import PdfTextReader

_INVOICE_PATH = "/internal/documents/supplier-invoice-extractions"
_INDEX_PATH = "/internal/documents/pdf-index-chunks"
_MAX_PDF_BYTES = 10 * 1024 * 1024
_MAX_PDF_PAGES = 30
_MAX_INDEX_CHUNKS = 512
_SECRET_FORMAT = re.compile(r"[!-~]{32,256}")


def _error(status: int, code: str, message: str) -> JSONResponse:
    return JSONResponse(
        {"error": {"code": code, "message": message}},
        status_code=status,
        headers={"Cache-Control": "no-store"},
    )


def _collect_index_chunks(reader: PdfTextReader) -> list[DocumentChunk] | None:
    chunks: list[DocumentChunk] = []
    for page in range(1, reader.page_count + 1):
        for chunk in chunk_page(page, reader.read_page(page)):
            if len(chunks) == _MAX_INDEX_CHUNKS:
                return None
            chunks.append(chunk)
    return chunks


def create_documents_router(
    *,
    internal_secret: str,
    extract: Callable[[PdfTextReader], Awaitable[SupplierInvoiceExtraction]],
) -> APIRouter:
    if not _SECRET_FORMAT.fullmatch(internal_secret):
        raise ValueError("Configure a valid intelligence service secret.")

    router = APIRouter()

    async def open_pdf(request: Request) -> PdfTextReader | JSONResponse:
        secrets = request.headers.getlist("x-internal-secret")
        if (
            len(secrets) != 1
            or not _SECRET_FORMAT.fullmatch(secrets[0])
            or not compare_digest(secrets[0], internal_secret)
        ):
            return _error(401, "unauthorized", "Unauthorized.")

        content_types = request.headers.getlist("content-type")
        if len(content_types) != 1 or content_types[0].strip().lower() != "application/pdf":
            return _error(415, "validation_error", "Expected application/pdf.")

        body = bytearray()
        async for chunk in request.stream():
            if len(body) + len(chunk) > _MAX_PDF_BYTES:
                return _error(413, "validation_error", "PDF exceeds the upload size limit.")
            body.extend(chunk)

        try:
            return await asyncio.to_thread(
                PdfTextReader, bytes(body), max_bytes=_MAX_PDF_BYTES, max_pages=_MAX_PDF_PAGES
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
        except (APIConnectionError, TimeoutError):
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
            chunks = await asyncio.to_thread(_collect_index_chunks, reader)
        except (PdfReadError, ValueError):
            return _error(400, "validation_error", "The PDF text could not be read.")

        if chunks is None:
            return _error(413, "validation_error", "The PDF exceeds the index chunk limit.")

        return JSONResponse(
            {"pageCount": reader.page_count, "chunks": [asdict(chunk) for chunk in chunks]},
            headers={"Cache-Control": "no-store"},
        )

    return router
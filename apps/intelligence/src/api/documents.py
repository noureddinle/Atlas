import asyncio
import re
from collections.abc import Awaitable, Callable
from hmac import compare_digest

from fastapi import APIRouter, Request, Response
from fastapi.responses import JSONResponse
from openai import APIConnectionError, APIError, APIStatusError

from src.documents.contract import SupplierInvoiceExtraction
from src.documents.pdf import PdfTextReader

_PATH = "/internal/documents/supplier-invoice-extractions"
_MAX_PDF_BYTES = 10 * 1024 * 1024
_MAX_PDF_PAGES = 30
_SECRET_FORMAT = re.compile(r"[!-~]{32,256}")


def _error(status: int, code: str, message: str) -> JSONResponse:
    return JSONResponse(
        {"error": {"code": code, "message": message}},
        status_code=status,
        headers={"Cache-Control": "no-store"},
    )


def create_documents_router(
    *,
    internal_secret: str,
    extract: Callable[[PdfTextReader], Awaitable[SupplierInvoiceExtraction]],
) -> APIRouter:
    if not _SECRET_FORMAT.fullmatch(internal_secret):
        raise ValueError("Configure a valid intelligence service secret.")

    router = APIRouter()

    @router.post(_PATH, response_model=SupplierInvoiceExtraction)
    async def extract_supplier_invoice(
        request: Request, response: Response
    ) -> SupplierInvoiceExtraction | JSONResponse:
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
            reader = await asyncio.to_thread(
                PdfTextReader, bytes(body), max_bytes=_MAX_PDF_BYTES, max_pages=_MAX_PDF_PAGES
            )
        except ValueError:
            return _error(400, "validation_error", "The PDF is invalid or unsupported.")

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

    return router
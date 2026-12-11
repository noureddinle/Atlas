from contextlib import closing
from io import BytesIO
from threading import Lock

from pypdfium2 import PdfDocument, PdfiumError

_PDFIUM_LOCK = Lock()
_SCALE = 200 / 72
_MAX_SIDE_PIXELS = 4096


def render_pdf_page_png(content: bytes, page: int) -> bytes:
    try:
        with _PDFIUM_LOCK, PdfDocument(content) as document:
            if not 1 <= page <= len(document):
                raise ValueError("Page number is outside the document.")

            with closing(document[page - 1]) as pdf_page:
                width, height = pdf_page.get_size()
                if not (
                    0 < width * _SCALE <= _MAX_SIDE_PIXELS
                    and 0 < height * _SCALE <= _MAX_SIDE_PIXELS
                ):
                    raise ValueError("PDF page exceeds the OCR image bounds.")

                with closing(pdf_page.render(scale=_SCALE)) as bitmap:
                    with bitmap.to_pil() as image, BytesIO() as output:
                        image.save(output, format="PNG")
                        return output.getvalue()
    except PdfiumError as error:
        raise ValueError("The PDF page could not be rendered.") from error
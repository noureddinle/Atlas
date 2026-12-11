from io import BytesIO

from pypdf import PdfReader
from pypdf.errors import PdfReadError

from .ocr import recognize_page_png
from .render import render_pdf_page_png

class PdfTextReader:
    def __init__(self, content: bytes, *, max_bytes: int, max_pages: int) -> None:
        if len(content) > max_bytes:
            raise ValueError("PDF exceeds the upload size limit.")
        if not content.startswith(b"%PDF-"):
            raise ValueError("The file is not a PDF.")

        try:
            reader = PdfReader(BytesIO(content), strict=True)
            if reader.is_encrypted:
                raise ValueError("Encrypted PDFs are unsupported.")
            page_count = len(reader.pages)
        except PdfReadError as error:
            raise ValueError("The PDF could not be opened.") from error

        if not 1 <= page_count <= max_pages:
            raise ValueError("PDF page count is outside the supported range.")

        self._content = content
        self._reader = reader
        self.page_count = page_count

    def read_page(self, page: int) -> str:
        if not 1 <= page <= self.page_count:
            raise ValueError("Page number is outside the document.")

        text = self._reader.pages[page - 1].extract_text().strip()
        if text:
            return text

        return recognize_page_png(render_pdf_page_png(self._content, page))
from .contract import SupplierInvoiceExtraction
from .pdf import PdfTextReader


def _normalize_whitespace(text: str) -> str:
    return " ".join(text.split())


class PdfEvidenceSession:
    def __init__(self, reader: PdfTextReader) -> None:
        self._reader = reader
        self._pages: dict[int, str] = {}

    def read_page(self, page: int) -> str:
        if page not in self._pages:
            self._pages[page] = self._reader.read_page(page)
        return self._pages[page]

    def verify(self, extraction: SupplierInvoiceExtraction) -> None:
        fields = (
            ("supplierName", extraction.supplier_name),
            ("invoiceNumber", extraction.invoice_number),
            ("issuedOn", extraction.issued_on),
            ("dueOn", extraction.due_on),
            ("currency", extraction.currency),
            ("subtotalMinor", extraction.subtotal_minor),
            ("taxMinor", extraction.tax_minor),
            ("totalMinor", extraction.total_minor),
            ("amountDueMinor", extraction.amount_due_minor),
        )

        for name, field in fields:
            if field is None:
                continue

            for evidence in field.evidence:
                text = self._pages.get(evidence.page)
                if text is None:
                    raise ValueError(f"Read page {evidence.page} before citing it for {name}.")

                excerpt = _normalize_whitespace(evidence.excerpt)
                if excerpt not in _normalize_whitespace(text):
                    raise ValueError(f"Use a passage from page {evidence.page} for {name}.")
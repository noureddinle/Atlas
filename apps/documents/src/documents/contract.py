from datetime import date
from typing import Annotated, Generic, Literal, Self, TypeVar

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    model_validator,
    FiniteFloat,
)
from pydantic.alias_generators import to_camel


def _bounded_amount(value: str) -> str:
    if int(value) > 2**63 - 1:
        raise ValueError("Amount exceeds BIGINT bounds.")
    return value


InvoiceText = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=256)
]
EvidenceText = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)
]
MinorAmount = Annotated[
    str,
    StringConstraints(pattern=r"^(0|[1-9][0-9]*)$", max_length=19),
    AfterValidator(_bounded_amount),
]
Value = TypeVar("Value")


class _DocumentContract(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        serialize_by_alias=True,
        extra="forbid",
        strict=True,
        hide_input_in_errors=True,
    )


class InvoiceEvidence(_DocumentContract):
    page: Annotated[int, Field(ge=1, le=9_007_199_254_740_991)]
    excerpt: EvidenceText


class ExtractedField(_DocumentContract, Generic[Value]):
    value: Value
    evidence: Annotated[list[InvoiceEvidence], Field(min_length=1, max_length=3)]


class SupplierInvoiceExtraction(_DocumentContract):
    version: Annotated[int, Field(ge=1, le=1)]
    supplier_name: ExtractedField[InvoiceText] | None
    invoice_number: ExtractedField[InvoiceText] | None
    issued_on: ExtractedField[date] | None
    due_on: ExtractedField[date] | None
    currency: ExtractedField[Literal["MAD"]] | None
    subtotal_minor: ExtractedField[MinorAmount] | None
    tax_minor: ExtractedField[MinorAmount] | None
    total_minor: ExtractedField[MinorAmount] | None
    amount_due_minor: ExtractedField[MinorAmount] | None

    @model_validator(mode="after")
    def require_currency_for_amounts(self) -> Self:
        amounts = (self.subtotal_minor, self.tax_minor, self.total_minor, self.amount_due_minor)
        if self.currency is None and any(amount is not None for amount in amounts):
            raise ValueError("Include evidence of MAD before returning amounts.")
        return self

def _require_embedding_text(value: str) -> str:
    if not value.strip():
        raise ValueError("Embedding text must contain between 1 and 1200 characters.")
    return value


EmbeddingText = Annotated[
    str,
    StringConstraints(min_length=1, max_length=1_200),
    AfterValidator(_require_embedding_text),
]
EmbeddingVector = Annotated[list[FiniteFloat], Field(min_length=1, max_length=4_096)]


class TextEmbeddingRequest(_DocumentContract):
    purpose: Literal["document", "query"]
    texts: Annotated[list[EmbeddingText], Field(min_length=1, max_length=16)]

    @model_validator(mode="after")
    def require_single_query(self) -> Self:
        if self.purpose == "query" and len(self.texts) != 1:
            raise ValueError("A search query requires exactly one text.")
        return self


class TextEmbeddingResponse(_DocumentContract):
    model: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=256)
    ]
    dimensions: Annotated[int, Field(ge=1, le=4_096)]
    vectors: Annotated[list[EmbeddingVector], Field(min_length=1, max_length=16)]

    @model_validator(mode="after")
    def check_vectors(self) -> Self:
        if any(len(vector) != self.dimensions or not any(vector) for vector in self.vectors):
            raise ValueError("Each vector must be nonzero and match the declared dimensions.")
        return self
from typing import Annotated, Self

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    HttpUrl,
    StringConstraints,
    model_validator,
)

from .enums import DocumentType, IssueCode
from .fields import ExtractedFields


NonEmptyText = Annotated[
    str,
    StringConstraints(
        strict=True,
        strip_whitespace=True,
        min_length=1,
        max_length=256,
    ),
]

Milliseconds = Annotated[int, Field(strict=True, ge=0)]


class _Contract(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        hide_input_in_errors=True,
    )


class ExpectedIdentity(_Contract):
    """Comparison values supplied by the caller, never extraction hints."""

    full_name: NonEmptyText | None = Field(default=None, repr=False)
    cin: NonEmptyText | None = Field(default=None, repr=False)


class CheckRequest(_Contract):
    document_type: DocumentType
    file_url: HttpUrl = Field(repr=False)
    expected: ExpectedIdentity | None = Field(default=None, repr=False)


class Issue(_Contract):
    code: IssueCode
    message: NonEmptyText
    field: NonEmptyText | None = None


class CheckResponse(_Contract):
    document_type: DocumentType
    detected_document_type: DocumentType | None
    extracted: ExtractedFields | None = Field(repr=False)
    issues: list[Issue]
    confidence: float = Field(
        strict=True,
        ge=0.0,
        le=1.0,
        allow_inf_nan=False,
        description="Heuristic extraction confidence, not proof of identity.",
    )
    model: NonEmptyText
    timings_ms: dict[str, Milliseconds]

    @model_validator(mode="after")
    def validate_consistency(self) -> Self:
        if self.extracted is None:
            if self.confidence != 0.0:
                raise ValueError(
                    "Confidence must be zero when extraction is unavailable."
                )
            if not self.issues:
                raise ValueError(
                    "An unavailable extraction must include an issue."
                )
        elif self.extracted.document_type != self.detected_document_type:
            raise ValueError(
                "Extracted fields must match the detected document type."
            )

        if (
            self.detected_document_type is not None
            and self.detected_document_type != self.document_type
            and not any(
                issue.code == IssueCode.WRONG_DOCUMENT_TYPE
                for issue in self.issues
            )
        ):
            raise ValueError(
                "A document type mismatch requires WRONG_DOCUMENT_TYPE."
            )

        return self
from datetime import date
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

from .enums import DocumentType


class _DocumentFields(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        strict=True,
        hide_input_in_errors=True,
    )


class NationalIdFields(_DocumentFields):
    document_type: Literal[
        DocumentType.NATIONAL_ID_FRONT,
        DocumentType.NATIONAL_ID_BACK,
    ]

    full_name_latin: str | None = None
    full_name_arabic: str | None = None
    cin_number: str | None = None
    birth_date: date | None = None
    expiry_date: date | None = None


class AeCardFields(_DocumentFields):
    document_type: Literal[DocumentType.AE_CARD]

    full_name: str | None = None
    ae_number: str | None = None
    activity: str | None = None
    issue_date: date | None = None


class RibFields(_DocumentFields):
    document_type: Literal[DocumentType.RIB]

    holder_name: str | None = None
    bank_name: str | None = None
    rib_24_digits: str | None = None


ExtractedFields = Annotated[
    NationalIdFields | AeCardFields | RibFields,
    Field(discriminator="document_type"),
]
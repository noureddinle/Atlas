from enum import StrEnum


class DocumentType(StrEnum):
    NATIONAL_ID_FRONT = "national_id_front"
    NATIONAL_ID_BACK = "national_id_back"
    AE_CARD = "ae_card"
    RIB = "rib"


class IssueCode(StrEnum):
    WRONG_DOCUMENT_TYPE = "WRONG_DOCUMENT_TYPE"
    BLURRY = "BLURRY"
    GLARE = "GLARE"
    CROPPED = "CROPPED"
    LOW_RESOLUTION = "LOW_RESOLUTION"
    MISSING_FIELD = "MISSING_FIELD"
    EXPIRED = "EXPIRED"
    NAME_MISMATCH = "NAME_MISMATCH"
    CIN_MISMATCH = "CIN_MISMATCH"
    RIB_KEY_INVALID = "RIB_KEY_INVALID"
    UNREADABLE = "UNREADABLE"
from hmac import compare_digest
from typing import Annotated

from fastapi import Depends, Header, HTTPException, status

from src.config.settings import Settings, get_settings


async def require_internal_secret(
    settings: Annotated[Settings, Depends(get_settings)],
    internal_secrets: Annotated[
        list[str] | None,
        Header(alias="X-Internal-Secret"),
    ] = None,
) -> None:
    if internal_secrets is None or len(internal_secrets) != 1:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unauthorized",
        )

    provided = internal_secrets[0]
    expected = settings.service_secret.get_secret_value()

    if (
        not 32 <= len(provided) <= 256
        or not provided.isascii()
        or not compare_digest(provided, expected)
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unauthorized",
        )
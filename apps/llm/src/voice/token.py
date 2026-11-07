from time import time
from uuid import uuid4

import jwt
from pydantic import BaseModel, ConfigDict, Field, SecretStr, ValidationError


VOICE_TOKEN_TTL_SECONDS = 60
VOICE_TOKEN_ISSUER = "software-api"
VOICE_TOKEN_AUDIENCE = "software-voice"

_TOKEN_TYPE = "voice+jwt"
_MAX_TOKEN_LENGTH = 4096


class InvalidVoiceToken(ValueError):
    def __init__(self) -> None:
        super().__init__("Invalid or expired voice token.")


class VoiceTokenClaims(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        strict=True,
        frozen=True,
        hide_input_in_errors=True,
    )

    iss: str = VOICE_TOKEN_ISSUER
    aud: str = VOICE_TOKEN_AUDIENCE
    sub: str = Field(min_length=1, max_length=128, repr=False)
    iat: int = Field(ge=0)
    exp: int = Field(ge=0)
    jti: str = Field(min_length=1, max_length=64)


class VoiceTokenService:
    """Issue and verify short-lived tokens for voice connections."""

    def __init__(self, *, signing_key: SecretStr) -> None:
        if len(signing_key.get_secret_value().encode("utf-8")) < 32:
            raise ValueError(
                "Voice token signing key must contain at least 32 bytes."
            )

        self._signing_key = signing_key

    def issue(self, *, subject: str) -> str:
        now = int(time())

        claims = VoiceTokenClaims(
            sub=subject,
            iat=now,
            exp=now + VOICE_TOKEN_TTL_SECONDS,
            jti=uuid4().hex,
        )

        return jwt.encode(
            claims.model_dump(),
            self._signing_key.get_secret_value(),
            algorithm="HS256",
            headers={"typ": _TOKEN_TYPE},
        )

    def verify(self, token: str) -> VoiceTokenClaims:
        if not token or len(token) > _MAX_TOKEN_LENGTH:
            raise InvalidVoiceToken()

        try:
            decoded = jwt.decode_complete(
                token,
                self._signing_key.get_secret_value(),
                algorithms=["HS256"],
                issuer=VOICE_TOKEN_ISSUER,
                audience=VOICE_TOKEN_AUDIENCE,
                options={
                    "require": ["iss", "aud", "sub", "iat", "exp", "jti"],
                    "strict_aud": True,
                },
            )

            claims = VoiceTokenClaims.model_validate(decoded["payload"])
        except (jwt.InvalidTokenError, ValidationError):
            raise InvalidVoiceToken() from None

        if (
            decoded["header"].get("typ") != _TOKEN_TYPE
            or not 0 < claims.exp - claims.iat <= VOICE_TOKEN_TTL_SECONDS
        ):
            raise InvalidVoiceToken()

        return claims
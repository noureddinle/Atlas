from dataclasses import dataclass
from time import time
from typing import Literal
from uuid import uuid4

import jwt
from pydantic import Field, SecretStr, ValidationError

from src.chat.contracts import ChatScope, Contract, Identifier, Locale
from src.voice.grants import VoiceGrantStore


VOICE_TOKEN_TTL_SECONDS = 60
VOICE_TOKEN_ISSUER = "software-api"
VOICE_TOKEN_AUDIENCE = "software-voice"
_TOKEN_TYPE = "voice-ref+jwt"
_MAX_TOKEN_LENGTH = 4096


class InvalidVoiceToken(ValueError):
    def __init__(self) -> None:
        super().__init__("Invalid, expired or already used voice token.")


class VoiceTokenClaims(Contract):
    """Signed, not encrypted: every claim here is readable by the browser."""

    iss: Literal["software-api"] = VOICE_TOKEN_ISSUER
    aud: Literal["software-voice"] = VOICE_TOKEN_AUDIENCE
    sub: Identifier = Field(repr=False)
    merchant_id: Identifier = Field(alias="merchantId", repr=False)
    locale: Locale = "en"
    iat: int = Field(ge=0)
    exp: int = Field(ge=0)
    jti: str = Field(pattern=r"^[0-9a-f]{32}$")


@dataclass(frozen=True, slots=True)
class VoiceAdmission:
    """What a redeemed voice token grants: the scope stays server-side."""

    scope: ChatScope
    locale: Locale


class VoiceTokenService:
    def __init__(
        self,
        *,
        signing_key: SecretStr,
        grants: VoiceGrantStore,
    ) -> None:
        if len(signing_key.get_secret_value().encode("utf-8")) < 32:
            raise ValueError("Voice token signing key must contain at least 32 bytes.")
        self._signing_key = signing_key
        self._grants = grants

    def issue(self, *, scope: ChatScope, locale: Locale = "en") -> tuple[str, VoiceTokenClaims]:
        now = int(time())
        claims = VoiceTokenClaims(
            sub=scope.user_id,
            merchant_id=scope.merchant_id,
            locale=locale,
            iat=now,
            exp=now + VOICE_TOKEN_TTL_SECONDS,
            jti=uuid4().hex,
        )
        token = jwt.encode(
            claims.model_dump(mode="json", by_alias=True),
            self._signing_key.get_secret_value(),
            algorithm="HS256",
            headers={"typ": _TOKEN_TYPE},
        )
        if len(token) > _MAX_TOKEN_LENGTH:
            raise ValueError("Voice token exceeds the supported size.")
        # Store the grant only after the token is built, so a failure stores nothing.
        self._grants.put(jti=claims.jti, scope=scope, expires_at=claims.exp)
        return token, claims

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
                    "require": ["iss", "aud", "sub", "merchantId", "iat", "exp", "jti"],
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

    def redeem(self, token: str) -> VoiceAdmission:
        """Verify the token and take its grant. A token works exactly once."""
        claims = self.verify(token)
        scope = self._grants.take(claims.jti)
        if (
            scope is None
            or scope.user_id.lower() != claims.sub.lower()
            or scope.merchant_id.lower() != claims.merchant_id.lower()
        ):
            raise InvalidVoiceToken()
        return VoiceAdmission(scope=scope, locale=claims.locale)
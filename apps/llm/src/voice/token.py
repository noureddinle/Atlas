from time import time
from typing import Literal
from uuid import uuid4

import jwt
from pydantic import Field, SecretStr, ValidationError

from src.assistant.contracts import AssistantScope, Contract, Identifier, Locale, Mode


VOICE_TOKEN_TTL_SECONDS = 60
VOICE_TOKEN_ISSUER = "software-api"
VOICE_TOKEN_AUDIENCE = "software-voice"
_TOKEN_TYPE = "voice+jwt"
_MAX_TOKEN_LENGTH = 4096


class InvalidVoiceToken(ValueError):
    def __init__(self) -> None:
        super().__init__("Invalid or expired voice token.")


class VoiceTokenClaims(Contract):
    iss: Literal["software-api"] = VOICE_TOKEN_ISSUER
    aud: Literal["software-voice"] = VOICE_TOKEN_AUDIENCE
    sub: Identifier = Field(repr=False)
    merchant_id: Identifier = Field(alias="merchantId", repr=False)
    mode: Mode
    tool_token: SecretStr = Field(
        alias="toolToken", min_length=1, max_length=2048, repr=False
    )
    locale: Locale = "en"
    iat: int = Field(ge=0)
    exp: int = Field(ge=0)
    jti: str = Field(pattern=r"^[0-9a-f]{32}$")

    @property
    def scope(self) -> AssistantScope:
        return AssistantScope(
            user_id=self.sub,
            merchant_id=self.merchant_id,
            mode=self.mode,
            tool_token=self.tool_token,
        )


class VoiceTokenService:
    def __init__(self, *, signing_key: SecretStr) -> None:
        if len(signing_key.get_secret_value().encode("utf-8")) < 32:
            raise ValueError("Voice token signing key must contain at least 32 bytes.")
        self._signing_key = signing_key

    def issue(self, *, scope: AssistantScope, locale: Locale = "en") -> str:
        now = int(time())
        claims = VoiceTokenClaims(
            sub=scope.user_id,
            merchant_id=scope.merchant_id,
            mode=scope.mode,
            tool_token=scope.tool_token,
            locale=locale,
            iat=now,
            exp=now + VOICE_TOKEN_TTL_SECONDS,
            jti=uuid4().hex,
        )
        payload = claims.model_dump(mode="json", by_alias=True)
        # SecretStr's default JSON representation is redacted; sign the actual grant.
        payload["toolToken"] = scope.tool_token.get_secret_value()
        token = jwt.encode(
            payload,
            self._signing_key.get_secret_value(),
            algorithm="HS256",
            headers={"typ": _TOKEN_TYPE},
        )
        if len(token) > _MAX_TOKEN_LENGTH:
            raise ValueError("Voice token exceeds the supported size.")
        return token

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
                    "require": [
                        "iss",
                        "aud",
                        "sub",
                        "merchantId",
                        "mode",
                        "toolToken",
                        "iat",
                        "exp",
                        "jti",
                    ],
                    "strict_aud": True,
                },
            )
            claims = VoiceTokenClaims.model_validate(decoded["payload"])
            # Validate the same scope constraints as trusted text requests.
            _ = claims.scope
        except (jwt.InvalidTokenError, ValidationError):
            raise InvalidVoiceToken() from None
        if (
            decoded["header"].get("typ") != _TOKEN_TYPE
            or not 0 < claims.exp - claims.iat <= VOICE_TOKEN_TTL_SECONDS
        ):
            raise InvalidVoiceToken()
        return claims

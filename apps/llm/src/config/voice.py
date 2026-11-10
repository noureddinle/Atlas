from functools import lru_cache
from typing import Annotated, Literal, Self

from pydantic import (
    AnyHttpUrl,
    AnyUrl,
    Field,
    SecretStr,
    field_validator,
    model_validator,
)
from pydantic_settings import BaseSettings, SettingsConfigDict

from .settings import REPOSITORY_ROOT, SERVICE_ROOT


Origin = Annotated[str, Field(min_length=1, max_length=2048)]


class VoiceSettings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="VOICE_",
        env_file=(
            REPOSITORY_ROOT / ".env",
            SERVICE_ROOT / ".env",
        ),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
        populate_by_name=True,
        frozen=True,
        hide_input_in_errors=True,
    )

    environment: Literal["development", "test", "production"] = Field(
        default="development",
        validation_alias="NODE_ENV",
    )
    token_signing_key: SecretStr = Field(repr=False)
    allowed_origins: tuple[Origin, ...] = Field(min_length=1, max_length=20)
    websocket_url: AnyUrl = Field(default="ws://localhost:8000/voice/stream")

    auth_timeout_seconds: int = Field(default=5, ge=1, le=15)
    idle_timeout_seconds: int = Field(default=60, ge=10, le=600)
    send_timeout_seconds: int = Field(default=10, ge=1, le=30)
    max_session_seconds: int = Field(default=900, ge=60, le=3600)

    @field_validator("token_signing_key")
    @classmethod
    def validate_signing_key(cls, value: SecretStr) -> SecretStr:
        secret = value.get_secret_value()

        if not 32 <= len(secret) <= 256:
            raise ValueError("VOICE_TOKEN_SIGNING_KEY must contain 32–256 characters.")

        if not all(33 <= ord(character) <= 126 for character in secret):
            raise ValueError(
                "VOICE_TOKEN_SIGNING_KEY must contain printable ASCII "
                "characters without spaces."
            )

        return value

    @field_validator("allowed_origins")
    @classmethod
    def validate_origins(cls, values: tuple[str, ...]) -> tuple[str, ...]:
        origins: list[str] = []

        for value in values:
            url = AnyHttpUrl(value)

            if (
                url.host is None
                or "*" in url.host
                or url.path not in (None, "/")
                or any(
                    component is not None
                    for component in (
                        url.username,
                        url.password,
                        url.query,
                        url.fragment,
                    )
                )
            ):
                raise ValueError(
                    "VOICE_ALLOWED_ORIGINS must contain HTTP(S) origins "
                    "without wildcards, credentials, paths, queries, "
                    "or fragments."
                )

            origins.append(str(url).removesuffix("/"))

        return tuple(dict.fromkeys(origins))

    @model_validator(mode="after")
    def validate_production(self) -> Self:
        url = self.websocket_url
        if (
            url.scheme not in ("ws", "wss")
            or url.host is None
            or any(
                component is not None
                for component in (url.username, url.password, url.query, url.fragment)
            )
        ):
            raise ValueError(
                "VOICE_WEBSOCKET_URL must be a WS(S) URL without credentials, query or fragment."
            )
        if self.environment == "production":
            if url.scheme != "wss":
                raise ValueError("VOICE_WEBSOCKET_URL must use WSS in production.")
            if any(
                not origin.startswith("https://") for origin in self.allowed_origins
            ):
                raise ValueError("VOICE_ALLOWED_ORIGINS must use HTTPS in production.")

            if self.token_signing_key.get_secret_value().startswith("local-only-"):
                raise ValueError(
                    "Replace the development VOICE_TOKEN_SIGNING_KEY in production."
                )

        return self


@lru_cache(maxsize=1)
def get_voice_settings() -> VoiceSettings:
    return VoiceSettings()

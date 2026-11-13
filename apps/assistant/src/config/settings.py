from functools import lru_cache
from pathlib import Path
from typing import Annotated, Literal, Self

from pydantic import (
    AnyHttpUrl,
    Field,
    SecretStr,
    StringConstraints,
    field_validator,
    model_validator,
)
from pydantic_settings import BaseSettings, SettingsConfigDict


SERVICE_ROOT = Path(__file__).resolve().parents[2]
REPOSITORY_ROOT = SERVICE_ROOT.parents[1]

ModelName = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        min_length=1,
        max_length=256,
    ),
]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(
            REPOSITORY_ROOT / ".env",
            SERVICE_ROOT / ".env",
        ),
        env_file_encoding="utf-8",
        extra="ignore",
        env_ignore_empty=True,
        case_sensitive=False,
        populate_by_name=True,
        frozen=True,
        hide_input_in_errors=True,
    )

    environment: Literal["development", "test", "production"] = Field(
        default="development",
        validation_alias="NODE_ENV",
    )
    service_secret: SecretStr = Field(
        validation_alias="AI_SERVICE_SECRET",
        repr=False,
    )

    api_base_url: AnyHttpUrl = Field(validation_alias="API_SERVICE_URL")
    api_timeout_seconds: float = Field(
        default=10.0,
        gt=0,
        le=30,
        allow_inf_nan=False,
        validation_alias="AI_API_TIMEOUT_SECONDS",
    )
    max_tool_rounds: int = Field(
        default=6, ge=1, le=12, validation_alias="AI_MAX_TOOL_ROUNDS"
    )
    max_tool_calls: int = Field(
        default=8, ge=1, le=16, validation_alias="AI_MAX_TOOL_CALLS"
    )
    turn_timeout_seconds: float = Field(
        default=120.0,
        gt=0,
        le=120,
        allow_inf_nan=False,
        validation_alias="AI_TURN_TIMEOUT_SECONDS",
    )
    max_concurrent_turns: int = Field(
        default=4,
        ge=1,
        le=32,
        validation_alias="AI_MAX_CONCURRENT_TURNS",
    )
    max_background_turns: int = Field(
        default=1,
        ge=0,
        le=31,
        validation_alias="AI_MAX_BACKGROUND_TURNS",
    )
    turn_admission_timeout_seconds: float = Field(
        default=5.0,
        gt=0,
        le=10,
        allow_inf_nan=False,
        validation_alias="AI_TURN_ADMISSION_TIMEOUT_SECONDS",
    )
    vllm_base_url: AnyHttpUrl = Field(
        validation_alias="VLLM_BASE_URL",
    )
    vllm_model: ModelName = Field(
        default="google/gemma-4-E4B-it",
        validation_alias="VLLM_MODEL",
    )
    vllm_api_key: SecretStr | None = Field(
        default=None,
        validation_alias="VLLM_API_KEY",
        repr=False,
    )

    whisper_base_url: AnyHttpUrl = Field(
        validation_alias="WHISPER_BASE_URL",
    )
    whisper_model: ModelName = Field(
        validation_alias="WHISPER_MODEL",
    )
    whisper_api_key: SecretStr | None = Field(
        default=None,
        validation_alias="WHISPER_API_KEY",
        repr=False,
    )
    whisper_timeout_seconds: float = Field(
        default=60.0,
        gt=0,
        le=300,
        allow_inf_nan=False,
        validation_alias="WHISPER_TIMEOUT_SECONDS",
    )

    model_timeout_seconds: float = Field(
        default=30.0,
        gt=0,
        le=120,
        allow_inf_nan=False,
        validation_alias="AI_MODEL_TIMEOUT_SECONDS",
    )
    model_max_output_tokens: int = Field(
        default=1024,
        ge=128,
        le=4096,
        validation_alias="AI_MODEL_MAX_OUTPUT_TOKENS",
    )

    @field_validator("service_secret")
    @classmethod
    def validate_service_secret(cls, value: SecretStr) -> SecretStr:
        secret = value.get_secret_value()

        if not 32 <= len(secret) <= 256:
            raise ValueError("AI_SERVICE_SECRET must contain 32–256 characters.")

        if not all(33 <= ord(character) <= 126 for character in secret):
            raise ValueError(
                "AI_SERVICE_SECRET must contain printable ASCII "
                "characters without spaces."
            )

        return value

    @model_validator(mode="after")
    def validate_runtime(self) -> Self:
        if self.max_background_turns >= self.max_concurrent_turns:
            raise ValueError(
                "AI_MAX_BACKGROUND_TURNS must be smaller than "
                "AI_MAX_CONCURRENT_TURNS to preserve interactive capacity."
            )
        endpoints = (
            ("VLLM_BASE_URL", self.vllm_base_url),
            ("WHISPER_BASE_URL", self.whisper_base_url),
            ("API_SERVICE_URL", self.api_base_url),
        )

        for name, url in endpoints:
            if url is None:
                continue
            if any(
                component is not None
                for component in (
                    url.username,
                    url.password,
                    url.query,
                    url.fragment,
                )
            ):
                raise ValueError(
                    f"{name} must not contain credentials, a query, or a fragment."
                )

            if self.environment == "production" and url.scheme != "https":
                raise ValueError(f"{name} must use HTTPS in production.")

        if (
            self.environment == "production"
            and self.service_secret.get_secret_value().startswith("local-only-")
        ):
            raise ValueError("Replace the development AI_SERVICE_SECRET in production.")

        return self


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()

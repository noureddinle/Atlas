from functools import lru_cache
from typing import Literal

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

from .settings import REPOSITORY_ROOT, SERVICE_ROOT


class SearchSettings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(
            REPOSITORY_ROOT / ".env",
            SERVICE_ROOT / ".env",
        ),
        env_file_encoding="utf-8",
        env_ignore_empty=True,
        extra="ignore",
        case_sensitive=False,
        populate_by_name=True,
        frozen=True,
        hide_input_in_errors=True,
    )

    tavily_api_key: SecretStr | None = Field(
        default=None,
        validation_alias="TAVILY_API_KEY",
        repr=False,
    )

    timeout_seconds: float = Field(
        default=10.0,
        gt=0,
        le=30,
        allow_inf_nan=False,
        validation_alias="PUBLIC_SEARCH_TIMEOUT_SECONDS",
    )

    max_results: int = Field(
        default=5,
        ge=1,
        le=5,
        validation_alias="PUBLIC_SEARCH_MAX_RESULTS",
    )

    search_depth: Literal["basic", "advanced"] = Field(
        default="basic",
        validation_alias="TAVILY_SEARCH_DEPTH",
    )

    @field_validator("tavily_api_key")
    @classmethod
    def validate_tavily_api_key(
        cls,
        value: SecretStr | None,
    ) -> SecretStr | None:
        if value is None:
            return None

        key = value.get_secret_value()

        if not key or not all(33 <= ord(character) <= 126 for character in key):
            raise ValueError(
                "TAVILY_API_KEY must contain printable ASCII "
                "characters without spaces."
            )

        return value


@lru_cache(maxsize=1)
def get_search_settings() -> SearchSettings:
    return SearchSettings()
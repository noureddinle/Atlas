from functools import lru_cache

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

from .settings import REPOSITORY_ROOT, SERVICE_ROOT


class ChatWorkerSettings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="CHAT_WORKER_",
        env_file=(REPOSITORY_ROOT / ".env", SERVICE_ROOT / ".env"),
        env_file_encoding="utf-8",
        env_ignore_empty=True,
        extra="ignore",
        frozen=True,
        hide_input_in_errors=True,
    )

    database_url: SecretStr = Field(min_length=1, repr=False)


@lru_cache
def get_chat_worker_settings() -> ChatWorkerSettings:
    return ChatWorkerSettings()
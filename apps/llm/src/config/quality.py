from functools import lru_cache
from typing import Self

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

from .settings import REPOSITORY_ROOT, SERVICE_ROOT


class QualitySettings(BaseSettings):
    """Initial thresholds, to be calibrated against document fixtures."""

    model_config = SettingsConfigDict(
        env_prefix="AI_QUALITY_",
        env_file=(
            REPOSITORY_ROOT / ".env",
            SERVICE_ROOT / ".env",
        ),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
        frozen=True,
        allow_inf_nan=False,
        hide_input_in_errors=True,
    )

    # Resolution checks use the original image dimensions.
    min_short_edge: int = Field(default=480, ge=64, le=8192)
    min_long_edge: int = Field(default=800, ge=128, le=8192)

    # Other checks use an analysis copy, resized without upscaling.
    analysis_long_edge: int = Field(default=1024, ge=256, le=4096)

    # Lower Laplacian variance indicates less sharp detail.
    blur_variance_threshold: float = Field(default=100.0, gt=0)
    blocking_blur_variance_threshold: float = Field(default=15.0, ge=0)

    # Bright-region evidence contributes to an advisory glare check.
    glare_brightness_threshold: int = Field(default=250, ge=128, le=255)
    glare_area_ratio_threshold: float = Field(default=0.08, gt=0, le=1)

    # Document contour detection and proximity to the image border.
    canny_low_threshold: int = Field(default=50, ge=0, le=255)
    canny_high_threshold: int = Field(default=150, gt=0, le=255)
    min_document_area_ratio: float = Field(default=0.20, gt=0, le=1)
    crop_border_margin_ratio: float = Field(default=0.015, gt=0, lt=0.1)

    @model_validator(mode="after")
    def validate_relationships(self) -> Self:
        if self.min_short_edge > self.min_long_edge:
            raise ValueError(
                "min_short_edge must not exceed min_long_edge."
            )

        if (
            self.blocking_blur_variance_threshold
            >= self.blur_variance_threshold
        ):
            raise ValueError(
                "blocking_blur_variance_threshold must be lower "
                "than blur_variance_threshold."
            )

        if self.canny_low_threshold >= self.canny_high_threshold:
            raise ValueError(
                "canny_low_threshold must be lower than "
                "canny_high_threshold."
            )

        return self


@lru_cache(maxsize=1)
def get_quality_settings() -> QualitySettings:
    return QualitySettings()
"""Deployment settings (backend/.env) and engineering settings (editable in the interface)."""
from __future__ import annotations

from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[4]


class Deployment(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="SIGHTLINE_", env_file=ROOT / "backend" / ".env", extra="ignore",
                                      protected_namespaces=())

    data_dir: Path = Path("data/runtime")
    model_dir: Path = Path("models")
    samples_dir: Path = Path("data/samples")
    max_upload_mb: int = 500
    max_video_seconds: float = 900
    job_timeout_s: float = 3600
    upload_retention_h: float = 24
    threads: int = 0
    device: Literal["auto", "cpu", "cuda"] = "auto"
    remote_camera: bool = False  # may other devices switch on the camera attached to this computer?
    allowed_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    access_key: str = ""

    @model_validator(mode="after")
    def _absolute(self):
        for f in ("data_dir", "model_dir", "samples_dir"):
            p = getattr(self, f)
            if not p.is_absolute():
                setattr(self, f, ROOT / p)
        return self

    @property
    def origins(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]


class EngineSettings(BaseModel):
    """Every engineering assumption in one place. Stored with each analysis."""

    # camera
    camera_height_m: float = Field(1.3, ge=0.5, le=4, description="Lens height above the road")
    hfov_deg: float = Field(70, ge=20, le=150, description="Horizontal field of view")
    focal_px: float | None = Field(None, gt=50, le=10000, description="Calibrated focal length, overrides the field of view")
    horizon_frac: float = Field(0.5, ge=0.1, le=0.9, description="Horizon height as a share of image height from the top")
    horizon_mode: Literal["auto", "fixed"] = "auto"
    camera_calibrated: bool = False
    # vehicle and driver
    reaction_time_s: float = Field(2.5, ge=0.5, le=5, description="Perception and brake reaction time, IRC 73-2023 clause 5.3.2")
    friction: Literal["irc66", "wet_worn", "loose", "custom"] = "irc66"
    custom_mu: float | None = Field(None, ge=0.05, le=0.9)
    grade: float = Field(0.0, ge=-0.25, le=0.25, description="Road gradient as a decimal, negative downhill. -0.05 is 5 % down")
    lateral_friction: float = Field(0.15, ge=0.05, le=0.5, description="Design side friction in bends, IRC 73-2023")
    superelevation: float = Field(0.0, ge=0, le=0.1)
    standstill_margin_m: float = Field(5.0, ge=0, le=30)
    # decision
    alpha: float = Field(0.10, ge=0.04, le=0.4, description="Share of frames allowed to exceed the bound on calibration data")
    domain_inflation: float = Field(1.5, ge=1.0, le=4, description="Extra margin because the camera and roads differ from KITTI")
    min_confidence: float = Field(0.80, ge=0.5, le=0.94, description="Required mean road score along the corridor")
    posted_limit_kmh: float | None = Field(None, ge=10, le=130)
    speed_ceiling_kmh: float = Field(80, ge=20, le=120)
    fallback_kmh: float = Field(30, ge=5, le=60)
    night_range_m: float = Field(40, ge=10, le=150, description="Assumed dipped-beam range")
    light_mode: Literal["auto", "day", "night"] = Field("auto", description="Set night after dark. Automatic detection misses lit streets")
    # processing
    use_depth: bool = Field(False, description="Optional cross-check. No measurable gain on KITTI, about 1 s per frame on a 2-core CPU")
    detail: Literal["full", "fast"] = Field("full", description="Full looks twice, with a close-up of the far road. Fast looks once")
    depth_every: int = Field(1, ge=1, le=10)

    @model_validator(mode="after")
    def _mu(self):
        if self.friction == "custom" and self.custom_mu is None:
            raise ValueError("custom friction needs a value")
        return self

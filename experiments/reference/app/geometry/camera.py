"""Flat-ground pinhole camera. All range maths is done in inverse distance."""
from __future__ import annotations

import math
from dataclasses import dataclass, replace

import numpy as np


@dataclass(frozen=True)
class Camera:
    f: float              # focal length, px
    cx: float
    cy: float
    horizon: float        # image row of the horizon, px
    height: float         # metres above the road
    width: int
    img_height: int
    assumed: bool = True  # False when the calibration was supplied by the user

    @staticmethod
    def from_fov(width: int, img_height: int, hfov_deg: float, cam_height: float,
                 horizon_frac: float = 0.5, focal_px: float | None = None, assumed: bool = True) -> "Camera":
        f = focal_px if focal_px else (width / 2) / math.tan(math.radians(hfov_deg) / 2)
        return Camera(f, width / 2, img_height / 2, horizon_frac * img_height, cam_height, width, img_height, assumed)

    def with_horizon(self, row: float) -> "Camera":
        return replace(self, horizon=float(row))

    def _angle(self, v):
        """Depression angle of row v below the horizon, radians."""
        return np.arctan((np.asarray(v, float) - self.cy) / self.f) - math.atan((self.horizon - self.cy) / self.f)

    def rho(self, v):
        """Inverse ground distance (1/m) for image row v. Zero at and above the horizon."""
        return np.maximum(np.tan(np.maximum(self._angle(v), 0.0)) / self.height, 0.0)

    def row(self, d):
        """Image row where flat ground at distance d (m) appears."""
        a = np.arctan(self.height / np.asarray(d, float)) + math.atan((self.horizon - self.cy) / self.f)
        return self.cy + self.f * np.tan(a)

    def col(self, x, d):
        return self.cx + self.f * np.asarray(x, float) / np.asarray(d, float)

    def lateral(self, u, d):
        return (np.asarray(u, float) - self.cx) * np.asarray(d, float) / self.f

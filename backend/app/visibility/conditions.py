"""Image-condition cues from plain image statistics, and the daytime fog range.

These are transparent rules, not a trained weather classifier. Rain and wet surfaces are
not inferred: the user declares the surface.
"""
from __future__ import annotations

import math
from dataclasses import dataclass

import cv2
import numpy as np

from app.geometry.camera import Camera


@dataclass(frozen=True)
class Conditions:
    light: str            # "day" | "dim" | "night"
    haze: bool            # low contrast around the horizon
    fog_range: float | None  # m, meteorological visibility from Koschmieder, daytime only
    luma: float
    sharpness: float
    horizon_contrast: float


def fog_visibility(gray: np.ndarray, road: np.ndarray | None, cam: Camera, scale: float) -> float | None:
    """Daytime fog visibility after Hautiere et al. (2006).

    With L(d) = L0 e^{-kd} + A (1 - e^{-kd}) and d proportional to 1/(v - v_h), the road
    luminance profile has an inflection at v_i with k = 2 (v_i - v_h) / lambda, lambda = f H.
    Visibility is 3 / k at 5 % contrast. Returns None when the profile has no fog signature.
    """
    h = gray.shape[0]
    vh = cam.horizon / scale
    c = gray.shape[1] // 2
    half = max(4, gray.shape[1] // 16)
    prof = np.median(gray[:, c - half:c + half], axis=1).astype(float)
    prof = cv2.GaussianBlur(prof[:, None], (1, 0), sigmaX=1, sigmaY=max(1.5, h / 120)).ravel()
    a, b = int(max(vh + 2, 0)), int(min(vh + 0.45 * h, h * 0.92))
    if b - a < 12:
        return None
    grad = np.diff(prof)[a:b]  # fog brightens upward, so d(prof)/d(row) < 0 below the horizon
    i = int(np.argmin(grad))
    top, bottom = prof[a], prof[b - 1]
    if top - bottom < 25 or i in (0, len(grad) - 1) or grad[i] > -0.35:
        return None
    # fog decays smoothly: most of the profile must fall monotonically
    if (grad < 0.15).mean() < 0.85:
        return None
    k = 2 * (a + i - vh) / (cam.f / scale * cam.height)
    return 3.0 / k if k > 0 else None


def assess(bgr: np.ndarray, cam: Camera, declared: str | None = None) -> Conditions:
    s = max(1.0, bgr.shape[1] / 480)
    small = cv2.resize(bgr, (round(bgr.shape[1] / s), round(bgr.shape[0] / s)), interpolation=cv2.INTER_AREA)
    gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
    h = gray.shape[0]
    luma = float(np.median(gray))
    sharp = float(cv2.Laplacian(gray, cv2.CV_32F).var())
    vh = int(np.clip(cam.horizon / s, 0.15 * h, 0.85 * h))
    band = gray[int(max(0, vh - 0.12 * h)):int(min(h, vh + 0.08 * h))].astype(np.float32)
    contrast = float(np.abs(cv2.Sobel(band, cv2.CV_32F, 1, 0, ksize=3)).mean() / 4)
    # a shaded road under a bright sky is dark in the median but is not night
    upper, sky = np.percentile(gray[:max(vh, 4)], [50, 92])
    light = "night" if luma < 50 and upper < 70 and sky < 130 else "dim" if luma < 75 else "day"
    # street lamps and auto-exposure defeat every brightness rule we tried, so a declaration wins
    light = declared or light
    haze = light != "night" and contrast < 2.5
    fog = fog_visibility(gray, None, cam, s) if haze else None
    return Conditions(light, haze, fog if fog and math.isfinite(fog) else None, luma, sharp, contrast)

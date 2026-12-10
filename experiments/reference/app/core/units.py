"""Unit conversions. Internals are SI; km/h exists only at the edges."""
from __future__ import annotations

import math

G = 9.81  # m/s^2


def kmh_to_ms(v: float) -> float:
    return v / 3.6


def ms_to_kmh(v: float) -> float:
    return v * 3.6


def finite(x: float | None) -> bool:
    return x is not None and math.isfinite(x)

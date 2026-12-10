"""One-sided split-conformal calibration in the inverse-distance domain.

For a flat-ground camera, inverse distance rho = 1/d is (nearly) linear in image row, so
pitch, horizon and segmentation errors act on rho almost additively. The same errors act
on d as d^2, and d diverges at the horizon. We therefore calibrate on

    s_i = h_i (rho_true_i - rho_hat_i)          [radians, "equivalent pitch error"]

where s > 0 means the camera thought it could see further than it could. With q the
ceil((n+1)(1-alpha))-th smallest score,

    P( d_true >= 1 / (rho_hat + q/h) ) >= 1 - alpha

when calibration and test frames are exchangeable. Consequence: even an apparently
endless road (rho_hat = 0) is credited with at most h/q metres. We call that limit the
sight-credit ceiling.
"""
from __future__ import annotations

import json
import math
from dataclasses import dataclass
from pathlib import Path

import numpy as np

CALIBRATION_FILE = Path(__file__).resolve().parents[4] / "backend" / "src" / "config" / "calibration.json"


def conformal_quantile(scores, alpha: float) -> float:
    """Finite-sample-corrected upper quantile. Infinite when n is too small for alpha."""
    s = np.sort(np.asarray(scores, float))
    if s.size == 0 or not 0 < alpha < 1:
        raise ValueError("need scores and 0 < alpha < 1")
    if not np.isfinite(s).all():
        raise ValueError("scores must be finite")
    k = math.ceil((s.size + 1) * (1 - alpha) - 1e-9)
    return math.inf if k > s.size else float(s[k - 1])


@dataclass(frozen=True)
class Margins:
    """q_theta in radians, q_kappa in 1/m. `calibrated` is False for the hand-set fallback."""

    q_theta: float
    q_kappa: float
    alpha: float
    inflation: float
    calibrated: bool
    source: str
    n: int
    check: dict | None = None  # how often the development margin held on unseen recordings

    def rho_upper(self, rho_hat: float, cam_height: float) -> float:
        if not math.isfinite(rho_hat) or rho_hat < 0:
            raise ValueError("inverse distance must be finite and non-negative")
        return rho_hat + self.inflation * self.q_theta / cam_height

    def kappa_upper(self, kappa_hat: float) -> float:
        return abs(kappa_hat) + self.inflation * self.q_kappa

    def distance_ceiling(self, cam_height: float) -> float:
        return cam_height / (self.inflation * self.q_theta)


# Used only when calibration.json is missing. About 1 degree of pitch and a 250 m radius.
FALLBACK = dict(q_theta=0.0175, q_kappa=0.004)


def load_margins(alpha: float, inflation: float, path: Path = CALIBRATION_FILE, variant: str = "full") -> Margins:
    """Split alpha equally between sight distance and curvature (union bound)."""
    if inflation < 1:
        raise ValueError("inflation below 1 would shrink a calibrated margin")
    try:
        data = json.loads(path.read_text())
        q = lambda d: (conformal_quantile(d["scores_theta_rad"], alpha / 2), conformal_quantile(d["scores_kappa_per_m"], alpha / 2))
        q_t, q_k = q(data)
        if variant != "full":  # its own scores, but a cheaper mode never earns a smaller margin
            t, k = q(data[variant])
            q_t, q_k = max(q_t, t), max(q_k, k)
        if not (math.isfinite(q_t) and math.isfinite(q_k)):
            raise ValueError("too few calibration scores for this alpha")
        # a negative quantile would mean extending the estimate; never do that
        return Margins(max(q_t, 1e-4), max(q_k, 0.0), alpha, inflation, True, data["source"],
                       len(data["scores_theta_rad"]), data.get("check"))
    except (OSError, KeyError, ValueError) as e:
        return Margins(**FALLBACK, alpha=alpha, inflation=inflation, calibrated=False,
                       source=f"hand-set fallback ({e})", n=0)

"""Safe-speed recommendation and risk state for one frame.

The recommendation is the minimum of speeds that each constraint permits, evaluated at
the conservative end of that constraint's interval. There are no learned weights.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field

from app.core.types import RiskState
from app.core.units import ms_to_kmh
from app.safety_engine.friction import FrictionScenario
from app.safety_engine.stopping import max_speed_for_curvature, max_speed_for_distance, stopping_distance
from app.uncertainty.conformal import Margins

MODERATE_FRACTION = 0.85  # above this share of the recommended speed, headroom is thin


@dataclass(frozen=True)
class SafetyInputs:
    """rho_hat / kappa_hat are None when perception could not produce them."""

    rho_hat: float | None            # 1/m, inverse clear distance
    kappa_hat: float | None          # 1/m
    cam_height: float
    friction: FrictionScenario
    reaction_time: float
    grade: float = 0.0
    margin_m: float = 5.0
    lateral_friction: float = 0.15
    superelevation: float = 0.0
    speed_cap: float = 100 / 3.6     # posted limit or configured ceiling, m/s
    cap_label: str = "configured ceiling"


@dataclass
class SafetyResult:
    valid: bool
    speed: float | None              # m/s, conservative recommendation
    speed_point: float | None        # m/s, same calculation without uncertainty margins
    d_point: float | None
    d_lower: float | None
    v_sight: float | None = None
    v_curve: float | None = None
    limiting: str = "none"
    reasons: list[str] = field(default_factory=list)


def recommend(x: SafetyInputs, m: Margins) -> SafetyResult:
    if x.rho_hat is None or not math.isfinite(x.rho_hat) or x.rho_hat < 0:
        return SafetyResult(False, None, None, None, None, reasons=["Clear distance could not be estimated."])
    stop = lambda d: max_speed_for_distance(d, x.reaction_time, x.friction, x.grade, x.margin_m)
    d_point = math.inf if x.rho_hat == 0 else 1 / x.rho_hat
    d_lower = 1 / m.rho_upper(x.rho_hat, x.cam_height)
    v_sight, v_sight_pt = stop(d_lower), stop(d_point)

    reasons: list[str] = []
    if x.kappa_hat is None or not math.isfinite(x.kappa_hat):
        # Unknown curvature is not a straight road. The bend must lie inside the credited
        # distance, so it can only be bounded by what we can see; report it as unchecked.
        v_curve = v_curve_pt = None
        reasons.append("Curvature could not be estimated, so no bend limit was applied.")
    else:
        v_curve = max_speed_for_curvature(m.kappa_upper(x.kappa_hat), x.lateral_friction, x.superelevation)
        v_curve_pt = max_speed_for_curvature(x.kappa_hat, x.lateral_friction, x.superelevation)

    options = {"sight distance": v_sight, x.cap_label: x.speed_cap}
    if v_curve is not None:
        options["road curvature"] = v_curve
    limiting = min(options, key=options.get)
    speed = options[limiting]
    point = min(v for v in (v_sight_pt, v_curve_pt, x.speed_cap) if v is not None)
    return SafetyResult(True, speed, max(point, speed), None if math.isinf(d_point) else d_point, d_lower,
                        v_sight, v_curve, limiting, reasons)


def classify(v: float | None, r: SafetyResult) -> tuple[RiskState, str]:
    """Risk state from three interpretable comparisons.

    critical: faster than even the best-guess estimate supports
    high:     faster than the conservative bound supports
    moderate: within 15 % of the conservative bound
    """
    if v is None:
        return RiskState.INSUFFICIENT, "Vehicle speed is unknown, so risk was not assessed."
    if not math.isfinite(v) or v < 0:
        raise ValueError("speed must be a finite, non-negative number")
    if not r.valid or r.speed is None:
        return RiskState.INSUFFICIENT, "Perception was not reliable enough to assess risk."
    # limits round down, as everywhere else; the vehicle speed rounds to nearest
    k = lambda s: f"{math.floor(ms_to_kmh(s) + 1e-6)} km/h"
    now = f"{ms_to_kmh(v):.0f} km/h"
    if v > r.speed_point:
        return RiskState.CRITICAL, (f"{now} is above {k(r.speed_point)}, the speed supported by the best estimate "
                                    f"before any uncertainty margin. Limiting factor: {r.limiting}.")
    if v > r.speed:
        return RiskState.HIGH, (f"{now} is above the conservative limit of {k(r.speed)}. "
                                f"Limiting factor: {r.limiting}.")
    if v > MODERATE_FRACTION * r.speed:
        return RiskState.MODERATE, f"{now} is close to the conservative limit of {k(r.speed)}."
    return RiskState.LOW, f"{now} is below the conservative limit of {k(r.speed)}."


def stopping_at(v: float | None, x: SafetyInputs) -> float | None:
    return None if v is None else stopping_distance(v, x.reaction_time, x.friction, x.grade)

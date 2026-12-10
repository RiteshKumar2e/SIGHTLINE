"""Stopping distance and its inverse.

    d_stop(v) = v t_r + v^2 / (2 g (mu + G))

G is the road gradient as a decimal, negative downhill. d_stop is strictly increasing
in v whenever mu + G > 0, so it has a unique inverse. That monotonicity is what lets a
lower bound on distance become a bound on speed (docs/ALGORITHM.md, section 5).
"""
from __future__ import annotations

import math

from app.core.units import G
from app.safety_engine.friction import FrictionScenario

V_MAX = 60.0  # m/s, search ceiling only


def effective_decel(mu: float, grade: float) -> float:
    """Deceleration in m/s^2. Uphill grade is not credited; downhill is always charged."""
    return G * (mu + min(grade, 0.0))


def stopping_distance(v: float, t_r: float, friction: FrictionScenario, grade: float = 0.0) -> float:
    """Metres needed to stop from v (m/s). Infinite when the tyres cannot hold the grade."""
    if not math.isfinite(v) or v < 0:
        raise ValueError("speed must be a finite, non-negative number")
    if not math.isfinite(t_r) or t_r <= 0:
        raise ValueError("reaction time must be positive")
    a = effective_decel(friction.mu_at(v), grade)
    if a <= 0:
        return 0.0 if v == 0 else math.inf
    return v * t_r + v * v / (2 * a)


def max_speed_for_distance(d: float, t_r: float, friction: FrictionScenario, grade: float = 0.0,
                           margin: float = 0.0) -> float:
    """Largest v (m/s) with d_stop(v) + margin <= d."""
    if math.isnan(d) or d < 0 or margin < 0:
        raise ValueError("distance and margin must be non-negative numbers")
    usable = d - margin
    if usable <= 0:
        return 0.0
    if friction.mu is not None:  # closed form
        a = effective_decel(friction.mu, grade)
        if a <= 0:
            return 0.0
        if math.isinf(usable):
            return V_MAX
        return min(V_MAX, -a * t_r + math.sqrt((a * t_r) ** 2 + 2 * a * usable))
    lo, hi = 0.0, V_MAX  # speed-dependent friction: bisection on a monotone function
    if stopping_distance(hi, t_r, friction, grade) <= usable:
        return hi
    for _ in range(50):
        mid = (lo + hi) / 2
        if stopping_distance(mid, t_r, friction, grade) <= usable:
            lo = mid
        else:
            hi = mid
    return lo


def max_speed_for_curvature(kappa: float, lateral_friction: float, superelevation: float = 0.0) -> float:
    """v = sqrt(g (e + f) / kappa), kappa = 1/R in 1/m. Returns V_MAX for a straight road."""
    if math.isnan(kappa):
        raise ValueError("curvature is NaN")
    k = abs(kappa)
    demand = G * max(lateral_friction + superelevation, 0.0)
    if k < 1e-9:
        return V_MAX
    return min(V_MAX, math.sqrt(demand / k))

"""Stopping maths, safe speed, uncertainty and risk states."""
import itertools
import math

import numpy as np
import pytest
from pydantic import ValidationError

from app.core.types import Provenance, Quantity, RiskState
from app.core.units import G, kmh_to_ms, ms_to_kmh
from app.geometry.camera import Camera
from app.safety_engine.engine import SafetyInputs, classify, recommend
from app.safety_engine.friction import SCENARIOS, resolve
from app.safety_engine.stopping import V_MAX, max_speed_for_curvature, max_speed_for_distance, stopping_distance
from app.safety_engine.temporal import TemporalGuard
from app.uncertainty.conformal import Margins, conformal_quantile, load_margins

IRC = SCENARIOS["irc66"]
M = Margins(0.01, 0.002, 0.1, 1.0, True, "test", 100)


def inputs(rho=1 / 80, kappa=0.0, **kw):
    return SafetyInputs(rho, kappa, 1.3, kw.pop("friction", IRC), 2.5, speed_cap=kw.pop("speed_cap", 40.0), **kw)


def test_unit_round_trip():
    assert kmh_to_ms(36) == pytest.approx(10)
    assert ms_to_kmh(kmh_to_ms(73.2)) == pytest.approx(73.2)


# IRC 66-1976 Table 1. The 80 km/h row is printed as 118 m although its own components,
# 56 m and 72 m, sum to 128 m. The formula value is tested here.
@pytest.mark.parametrize("kmh,metres", [(20, 18), (25, 24), (30, 30), (40, 45), (50, 62), (60, 81), (65, 91), (80, 128), (100, 182)])
def test_matches_irc66_table(kmh, metres):
    assert stopping_distance(kmh_to_ms(kmh), 2.5, IRC) == pytest.approx(metres, abs=1.5)


def test_formula_by_hand():
    v, mu = 20.0, 0.25
    assert stopping_distance(v, 2.0, resolve("custom", mu)) == pytest.approx(40 + 400 / (2 * mu * G))


@pytest.mark.parametrize("key", list(SCENARIOS))
@pytest.mark.parametrize("grade", [-0.1, 0.0, 0.08])
def test_inverse_is_exact(key, grade):
    f = SCENARIOS[key]
    for d in (3, 12, 47.5, 130):
        v = max_speed_for_distance(d, 2.5, f, grade)
        assert stopping_distance(v, 2.5, f, grade) == pytest.approx(d, rel=1e-6)


def test_downhill_lengthens_and_uphill_gets_no_credit():
    flat = stopping_distance(20, 2.5, IRC)
    assert stopping_distance(20, 2.5, IRC, -0.06) > flat
    assert stopping_distance(20, 2.5, IRC, 0.06) == flat


def test_grade_steeper_than_friction_is_never_stoppable():
    f = resolve("custom", 0.1)
    assert math.isinf(stopping_distance(5, 2.5, f, -0.15))
    assert max_speed_for_distance(100, 2.5, f, -0.15) == 0


@pytest.mark.parametrize("bad", [math.nan, math.inf, -1])
def test_rejects_invalid_speed(bad):
    with pytest.raises(ValueError):
        stopping_distance(bad, 2.5, IRC)


def test_rejects_invalid_distance_and_friction():
    with pytest.raises(ValueError):
        max_speed_for_distance(math.nan, 2.5, IRC)
    for args in (("custom", None), ("custom", 2.0), ("ice",)):
        with pytest.raises(ValueError):
            resolve(*args)


def test_margin_swallowing_the_distance_means_stop():
    assert max_speed_for_distance(4, 2.5, IRC, margin=5) == 0


def test_curve_speed_by_hand_and_straight_road():
    assert max_speed_for_curvature(1 / 100, 0.15) == pytest.approx(math.sqrt(0.15 * G * 100))
    assert max_speed_for_curvature(0, 0.15) == V_MAX
    assert max_speed_for_curvature(-0.01, 0.15) == max_speed_for_curvature(0.01, 0.15)


# ---------- uncertainty ----------
def test_conformal_quantile_rank():
    assert conformal_quantile(range(1, 10), 0.1) == 9  # ceil(10 * 0.9) = 9th of 9
    assert math.isinf(conformal_quantile(range(1, 9), 0.1))  # 8 samples cannot support 90 %
    with pytest.raises(ValueError):
        conformal_quantile([1, math.nan], 0.1)


def test_conformal_coverage_on_exchangeable_data():
    rng = np.random.default_rng(1)
    hit = [rng.standard_t(3) <= conformal_quantile(rng.standard_t(3, 99), 0.1) for _ in range(4000)]
    assert np.mean(hit) == pytest.approx(0.9, abs=0.02)


def test_distance_coverage_equals_speed_coverage():
    """The central claim: the monotone map from distance to speed keeps the coverage event."""
    rng = np.random.default_rng(2)
    rho_true = rng.uniform(1 / 120, 1 / 10, 500)
    rho_hat = np.maximum(rho_true + rng.normal(0, 0.006, 500), 0)
    for t, h in zip(rho_true, rho_hat):
        d_lo, d_true = 1 / M.rho_upper(h, 1.3), 1 / t
        assert (d_lo <= d_true) == (max_speed_for_distance(d_lo, 2.5, IRC) <= max_speed_for_distance(d_true, 2.5, IRC) + 1e-9)


def test_sight_credit_has_a_ceiling():
    r = recommend(inputs(rho=0.0), M)
    assert r.valid and r.d_point is None
    assert r.d_lower == pytest.approx(1.3 / 0.01) == M.distance_ceiling(1.3)


def test_more_uncertainty_never_raises_speed():
    speeds = [recommend(inputs(), Margins(q, 0.002, 0.1, k, True, "", 9)).speed
              for k, q in itertools.product((1, 2), (0.002, 0.01, 0.03))]
    assert speeds[:3] == sorted(speeds[:3], reverse=True)
    assert all(b <= a for a, b in zip(speeds[:3], speeds[3:]))


def test_inflation_cannot_shrink_a_margin():
    with pytest.raises(ValueError):
        load_margins(0.1, 0.5)


def test_missing_calibration_is_labelled(tmp_path):
    m = load_margins(0.1, 1.5, tmp_path / "none.json")
    assert not m.calibrated and m.q_theta > 0


# ---------- recommendation and risk ----------
def test_recommendation_is_the_strictest_constraint():
    r = recommend(inputs(kappa=1 / 60), M)
    assert r.speed == min(r.v_sight, r.v_curve) and r.limiting == "road curvature"
    assert recommend(inputs(speed_cap=5.0), M).limiting == "configured ceiling"


@pytest.mark.parametrize("rho", [None, math.nan, math.inf, -0.1])
def test_invalid_perception_gives_no_number(rho):
    r = recommend(inputs(rho=rho), M)
    assert not r.valid and r.speed is None and r.d_lower is None
    assert classify(15.0, r)[0] is RiskState.INSUFFICIENT


def test_unknown_curvature_is_reported():
    r = recommend(inputs(kappa=None), M)
    assert r.v_curve is None and r.reasons


def test_risk_states():
    r = recommend(inputs(), M)
    assert r.speed < r.speed_point
    assert classify(r.speed * 0.5, r)[0] is RiskState.LOW
    assert classify(r.speed * 0.95, r)[0] is RiskState.MODERATE
    assert classify((r.speed + r.speed_point) / 2, r)[0] is RiskState.HIGH
    assert classify(r.speed_point + 0.1, r)[0] is RiskState.CRITICAL
    assert classify(None, r)[0] is RiskState.INSUFFICIENT
    with pytest.raises(ValueError):
        classify(math.nan, r)


def test_zero_speed_is_a_real_value_and_missing_is_not_zero():
    r = recommend(inputs(), M)
    assert classify(0.0, r)[0] is RiskState.LOW
    q = Quantity(value=None, unit="m", provenance=Provenance.ESTIMATED)
    assert q.provenance is Provenance.UNAVAILABLE and q.value is None
    assert Quantity(value=math.nan, unit="m", provenance=Provenance.ESTIMATED).value is None
    with pytest.raises(ValidationError):
        Quantity(value=1, unit="m", provenance=Provenance.UNAVAILABLE)


# ---------- temporal guard ----------
def test_guard_falls_at_once_and_rises_slowly():
    g = TemporalGuard(8.0)
    lo, hi = recommend(inputs(rho=1 / 30), M), recommend(inputs(rho=1 / 100), M)
    assert g.update(hi, inputs(), 0, None).speed == hi.speed
    assert g.update(lo, inputs(), 0.1, None).speed == lo.speed
    up = [g.update(hi, inputs(), 0.1, None).speed for _ in range(5)]
    assert max(b - a for a, b in zip([lo.speed] + up, up)) <= 0.1 + 1e-9


def test_guard_never_rises_while_blind():
    g, bad = TemporalGuard(8.0), recommend(inputs(rho=None), M)
    start = g.update(recommend(inputs(rho=1 / 25), M), inputs(), 0, None).speed
    seq = [g.update(bad, inputs(), 0.5, 6.0) for _ in range(12)]
    s = [start] + [x.speed for x in seq]
    assert all(b <= a for a, b in zip(s, s[1:])) and all(x.is_fallback for x in seq)
    assert s[-1] == 0  # the credited road has been used up


def test_guard_without_history_uses_the_fallback():
    out = TemporalGuard(8.0).update(recommend(inputs(rho=None), M), inputs(), 0, None)
    assert out.speed == 8.0 and out.is_fallback


# ---------- camera ----------
def test_camera_round_trip_and_horizon():
    c = Camera.from_fov(1280, 720, 70, 1.3)
    for d in (5, 20, 90):
        assert 1 / c.rho(c.row(d)) == pytest.approx(d)
    assert c.rho(c.horizon) == 0 and c.rho(0) == 0

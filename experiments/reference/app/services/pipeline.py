"""Per-frame analysis: pixels in, recommendation with provenance out."""
from __future__ import annotations

import logging
import math
import time
from typing import Any

import numpy as np
from pydantic import BaseModel

from app.core.config import EngineSettings
from app.core.types import Provenance as P, Quantity as Q, RiskState
from app.core.units import kmh_to_ms, ms_to_kmh
from app.geometry.camera import Camera
from app.geometry.curvature import HorizonTracker, PathEstimate, estimate_path, horizon_from_lines
from app.perception.models import ModelBundle
from app.safety_engine import friction as fr
from app.safety_engine.engine import SafetyInputs, classify, recommend, stopping_at
from app.safety_engine.temporal import TemporalGuard
from app.uncertainty.conformal import load_margins
from app.visibility.clear_distance import CORRIDOR_HALF, ROAD_THR, combine, corridor_cols
from app.visibility.conditions import assess

log = logging.getLogger("sightline.pipeline")


class SpeedInput(BaseModel):
    """Vehicle speed and where it came from. value None means there is no speed input."""

    value_kmh: float | None = None
    provenance: P = P.UNAVAILABLE


class FrameResult(BaseModel):
    index: int
    time_s: float
    valid: bool
    reasons: list[str]
    speed: Q
    recommended_speed: Q
    point_speed: Q
    sight_speed: Q
    curve_speed: Q
    is_fallback: bool
    guard_note: str
    clear_distance: Q
    stopping_distance: Q
    recommended_stopping_distance: Q
    curve_radius: Q
    grade_hint: Q
    fog_range: Q
    risk: RiskState
    risk_text: str
    limiting: str
    cues: dict[str, float]
    confidence: Q
    light: str
    haze: bool
    horizon_row: float
    horizon_source: str
    path_source: str
    objects: list[dict[str, Any]]
    overlay: dict[str, Any]
    timings_ms: dict[str, float]


def _polyline(cam: Camera, path: PathEstimate | None, d_end: float, off: float) -> list[list[float]]:
    z = np.geomspace(4, max(d_end, 5), 24)
    x = (path.x(z) if path else 0) + off
    return np.stack([cam.col(x, z), cam.row(z)], 1).round(1).tolist()


def _contours(mask: np.ndarray, scale: float) -> list[list[list[float]]]:
    import cv2
    cs, _ = cv2.findContours(mask.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    out = []
    for c in sorted(cs, key=cv2.contourArea, reverse=True)[:12]:
        if cv2.contourArea(c) >= 20:
            out.append((cv2.approxPolyDP(c, 1.2, True)[:, 0] * scale).round(0).astype(int).tolist())
    return out


NEAR_ROAD = 2.5  # m beyond the vehicle corridor


def _objects(found, nearest, cam: Camera, path: PathEstimate | None, road_seen: bool) -> list[dict[str, Any]]:
    """Distances come from where an object meets the ground, so they are given only when a road was recognised."""
    out = []
    for o in found:
        x1, _, x2, y2 = o.box
        rho = float(cam.rho(y2)) if y2 < 0.985 * cam.img_height else 0.0
        z = 1 / rho if road_seen and rho > 1 / 80 else None
        near = False
        if z is not None:
            lo, hi, _ = corridor_cols(cam, path, np.array([y2]))
            pad = NEAR_ROAD * cam.f / z
            near = bool(x2 > lo[0] - pad and x1 < hi[0] + pad)
        out.append(dict(label=o.label, score=round(o.score, 2), box=[round(b, 1) for b in o.box], in_path=o is nearest,
                        near_path=near, distance_m=None if z is None else round(z, 1)))
    return out


class Analyzer:
    """Stateful analyser for one video or live stream."""

    def __init__(self, models: ModelBundle, settings: EngineSettings, size: tuple[int, int]):
        self.models, self.s = models, settings
        self.friction = fr.resolve(settings.friction, settings.custom_mu)
        self.margins = load_margins(settings.alpha, settings.domain_inflation, variant=settings.detail)
        self.cam = Camera.from_fov(size[0], size[1], settings.hfov_deg, settings.camera_height_m,
                                   settings.horizon_frac, settings.focal_px, not settings.camera_calibrated)
        self.horizon = HorizonTracker(self.cam)
        self.guard = TemporalGuard(kmh_to_ms(settings.fallback_kmh))
        self.last_t: float | None = None
        self.n = 0
        self.depth = None

    def safety_inputs(self, rho: float | None, kappa: float | None) -> SafetyInputs:
        s = self.s
        cap, label = s.speed_ceiling_kmh, "configured ceiling"
        if s.posted_limit_kmh is not None and s.posted_limit_kmh <= cap:
            cap, label = s.posted_limit_kmh, "posted limit"
        return SafetyInputs(rho, kappa, s.camera_height_m, self.friction, s.reaction_time_s, s.grade,
                            s.standstill_margin_m, s.lateral_friction, s.superelevation, kmh_to_ms(cap), label)

    def frame(self, bgr: np.ndarray, t: float, speed: SpeedInput, index: int = 0) -> FrameResult:
        if bgr is None or bgr.ndim != 3 or bgr.shape[:2] != (self.cam.img_height, self.cam.width):
            raise ValueError("frame size changed or the frame is empty")
        s, tick, ms = self.s, time.perf_counter, {}
        t0 = tick()
        cond = assess(bgr, self.cam, None if s.light_mode == "auto" else s.light_mode)
        masks = self.models.get("yolop")(bgr, self.cam.horizon, far_crop=s.detail == "full")
        ms["road"] = (tick() - t0) * 1e3; t1 = tick()
        objects = self.models.get("yolox")(bgr) + masks.vehicles
        ms["objects"] = (tick() - t1) * 1e3; t1 = tick()
        depth, reasons = None, []
        if s.use_depth and self.n % s.depth_every == 0:
            try:
                depth = self.models.get("depth")(bgr)
            except RuntimeError as e:  # optional cross-check: say so and continue
                reasons.append("Depth cross-check is unavailable.")
                log.warning("%s", e)
            ms["depth"] = (tick() - t1) * 1e3; t1 = tick()
        self.n += 1

        road, lane = masks.road > ROAD_THR, masks.lane > 0.5
        cam, h_src = self.cam, "configured"
        if s.horizon_mode == "auto":
            cam, h_src = self.horizon.update(horizon_from_lines(lane, masks.scale, self.cam))
        path = estimate_path(road, lane, masks.scale, cam)

        optical = None
        if cond.light == "night":
            optical = (s.night_range_m, "assumed headlight range")
        elif cond.fog_range is not None:
            optical = (cond.fog_range, "fog visibility")
        cd, dev = combine(masks, objects, depth, cam, path, optical)

        rho = cd.rho
        if rho is None:
            reasons.append(cd.reason)
        elif cd.reason:  # the distance may still lower the advice, but it is not a usable estimate
            reasons.append(cd.reason)
            rho = None
        elif cd.confidence < s.min_confidence and cd.nearest is None:
            reasons.append(f"Road recognition confidence {cd.confidence:.2f} is below the required {s.min_confidence:.2f}.")
            rho = None
        if cond.sharpness < 12:
            reasons.append("The image is too blurred or featureless to judge distance.")
            rho = None
        if cond.haze and cond.fog_range is None:
            reasons.append("Contrast near the horizon is low and the visibility range could not be measured.")
            rho = None
        if cond.light == "night" and cond.horizon_contrast < 2.5:
            reasons.append("It is dark and contrast is low, so the headlight assumption cannot be relied on.")
            rho = None

        x = self.safety_inputs(rho, path.kappa if path else None)
        r = recommend(x, self.margins)
        reasons += r.reasons if rho is not None else []
        v = None if speed.value_kmh is None else kmh_to_ms(speed.value_kmh)
        # a rejected estimate cannot support a speed, but it can still lower the fallback
        rejected = None if r.valid or cd.rho is None else recommend(self.safety_inputs(cd.rho, x.kappa_hat), self.margins).speed
        g = self.guard.update(r, x, 0.0 if self.last_t is None else t - self.last_t, v, rejected)
        self.last_t = t
        # risk is judged against this frame's evidence, never against smoothed advice
        risk, text = classify(v, r)
        # raw estimates stay visible when rejected, flagged by valid=False
        dp = None if not cd.rho else 1 / cd.rho
        dl = None if cd.rho is None else 1 / self.margins.rho_upper(cd.rho, cam.height)
        ku = self.margins.kappa_upper(path.kappa) if path else None
        kmh = lambda a: None if a is None else ms_to_kmh(a)
        ms["geometry"] = (tick() - t1) * 1e3
        ms["total"] = (tick() - t0) * 1e3

        margin_note = (("Shortened by the uncertainty margin." + (f" In our test on unseen recordings the margin held for {self.margins.check['held']:.0%} of frames, short of its {self.margins.check['target']:.0%} target." if self.margins.check else ""))
                       if self.margins.calibrated else "Uncalibrated hand-set margin.")
        return FrameResult(
            index=index, time_s=t, valid=r.valid, reasons=reasons,
            speed=Q(value=speed.value_kmh, unit="km/h", provenance=speed.provenance),
            recommended_speed=Q(value=kmh(g.speed), unit="km/h", provenance=P.ASSUMED if g.is_fallback else P.DERIVED,
                                note=g.note),
            point_speed=Q(value=kmh(r.speed_point), unit="km/h", provenance=P.DERIVED, note="No uncertainty margin"),
            sight_speed=Q(value=kmh(r.v_sight), unit="km/h", provenance=P.DERIVED),
            curve_speed=Q(value=kmh(r.v_curve), unit="km/h", provenance=P.DERIVED),
            is_fallback=g.is_fallback, guard_note=g.note,
            clear_distance=Q(value=dp, lower=dl, unit="m", provenance=P.ESTIMATED, note=margin_note),
            stopping_distance=Q(value=stopping_at(v, x), unit="m", provenance=P.DERIVED,
                                note=f"Uses {self.friction.label}"),
            recommended_stopping_distance=Q(value=stopping_at(g.speed, x), unit="m", provenance=P.DERIVED),
            curve_radius=Q(value=1 / abs(path.kappa) if path and abs(path.kappa) > 1e-4 else None,
                           lower=1 / ku if ku else None, unit="m", provenance=P.ESTIMATED,
                           note="Straight within measurement error" if path and abs(path.kappa) <= 1e-4 else ""),
            # deviation of the depth map from a flat plane, as height per metre at 30 m
            grade_hint=Q(value=None if dev is None else float(np.clip(dev * cam.height * 100, -30, 30)), unit="%",
                         provenance=P.ESTIMATED, note="Indicative only. Not used in the calculation."),
            fog_range=Q(value=cond.fog_range, unit="m", provenance=P.ESTIMATED),
            risk=risk, risk_text=text, limiting=r.limiting,
            cues={k: round(1 / c, 1) for k, c in cd.cues.items() if c > 0},
            confidence=Q(value=round(cd.confidence, 3), unit="share", provenance=P.ESTIMATED,
                         note="Mean road score along the vehicle corridor"),
            light=cond.light, haze=cond.haze, horizon_row=cam.horizon, horizon_source=h_src,
            path_source=path.source if path else "none",
            objects=_objects(objects, cd.nearest, cam, path, road_seen=cd.end_row is not None),
            overlay=dict(width=cam.width, height=cam.img_height, road=_contours(road, masks.scale),
                         lanes=_contours(lane, masks.scale),
                         corridor=[_polyline(cam, path, dp, o) for o in (-CORRIDOR_HALF, CORRIDOR_HALF)] if dp else [],
                         point_row=float(cam.row(dp)) if dp else None, lower_row=float(cam.row(dl)) if dl else None),
            timings_ms={k: round(a, 1) for k, a in ms.items()})

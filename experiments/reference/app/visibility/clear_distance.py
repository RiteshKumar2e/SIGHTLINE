"""Clear distance: how far the vehicle's own corridor is visibly road and unobstructed.

Everything is expressed as inverse distance. Independent cues each vote for an obstruction
at some rho; the largest rho (the nearest obstruction) wins. Adding a cue can only shorten
the estimate.
"""
from __future__ import annotations

from dataclasses import dataclass, field

import cv2
import numpy as np

from app.geometry.camera import Camera
from app.geometry.curvature import PathEstimate
from app.perception.models import Detection, RoadMasks

ROAD_THR = 0.85           # chosen on development drives, middle of a flat region (docs/EXPERIMENTS.md)
CORRIDOR_HALF = 1.2       # m, half a car width plus 0.3 m
NEAR_MAX = 14.0           # m, road must be found at least this close
DEPTH_RATIO = 1.25         # alignment error on development drives stays within about 5 %
GAP_M = 0.10              # a break in the road longer than this share of distance is an end


@dataclass
class ClearDistance:
    rho: float | None = None                   # None: not estimable
    limited_by: str = "none"
    cues: dict[str, float] = field(default_factory=dict)  # cue -> rho
    confidence: float = 0.0                    # mean road probability over the accepted corridor
    end_row: float | None = None               # image px
    nearest: Detection | None = None
    reason: str = ""


def corridor_cols(cam: Camera, path: PathEstimate | None, rows: np.ndarray):
    """Left and right image columns of the vehicle corridor for image rows below the horizon."""
    z = 1 / np.maximum(cam.rho(rows), 1e-4)
    xc = path.x(z) if path else np.zeros_like(z)
    return cam.col(xc - CORRIDOR_HALF, z), cam.col(xc + CORRIDOR_HALF, z), z


def road_end(m: RoadMasks, cam: Camera, path: PathEstimate | None) -> tuple[float | None, float, float | None, str]:
    """Scan the corridor outward. Returns rho, confidence, end row in image px, reason."""
    gh, gw = m.road.shape
    rows = np.arange(gh - 1, -1, -1)
    v = (rows + 0.5) * m.scale
    ok = cam.rho(v) > 1 / 250
    rows, v = rows[ok], v[ok]
    if rows.size < 8:
        return None, 0.0, None, "The horizon setting leaves no road area in the image."
    lo, hi, z = corridor_cols(cam, path, v)
    prob = np.maximum(m.road, m.lane)
    share, conf = np.zeros(rows.size), np.zeros(rows.size)
    for i, r in enumerate(rows):
        a, b = int(np.clip(lo[i] / m.scale, 0, gw - 1)), int(np.clip(hi[i] / m.scale, 1, gw))
        seg = prob[r, a:max(b, a + 1)]
        share[i], conf[i] = (seg > ROAD_THR).mean(), seg.mean()
    free = share >= 0.6
    start = np.flatnonzero(free & (z <= NEAR_MAX))
    if not start.size:
        return None, float(conf[z <= NEAR_MAX].mean()) if (z <= NEAR_MAX).any() else 0.0, None, \
            "No road surface was recognised directly ahead of the vehicle."
    last = start[0]
    for i in range(start[0], rows.size):
        if free[i]:
            last = i
        elif z[i] > z[last] * (1 + GAP_M) and i - last >= 2:
            break
    rho = float(cam.rho(v[last] - 0.5 * m.scale))
    return rho, float(conf[start[0]:last + 1].mean()), float(v[last]), ""


def obstacle_rho(dets: list[Detection], cam: Camera, path: PathEstimate | None) -> tuple[float | None, Detection | None]:
    """Nearest detection whose ground contact lies in the corridor."""
    best, who = None, None
    for d in dets:
        x1, _, x2, y2 = d.box
        y2 = min(y2, cam.img_height - 1.0)
        rho = float(cam.rho(y2))
        if rho <= 1 / 250:
            continue
        lo, hi, _ = corridor_cols(cam, path, np.array([y2]))
        inset = 0.1 * (x2 - x1)  # boxes are loose at the sides
        if x2 - inset > lo[0] and x1 + inset < hi[0] and (best is None or rho > best):
            best, who = rho, d
    return best, who


def depth_rho(depth: np.ndarray, m: RoadMasks, cam: Camera, path: PathEstimate | None,
              rho_road: float) -> tuple[float | None, float | None]:
    """Cross-check from relative inverse depth.

    The network output is affine in true inverse depth, so it is aligned to the flat road
    nearby (5 to 18 m) and extrapolated outward. Returns the rho at which the corridor
    first stands clearly nearer than flat ground, and the grade-like deviation beyond 20 m.
    """
    gh, gw = m.road.shape
    d = cv2.resize(depth, (gw, gh), interpolation=cv2.INTER_LINEAR)
    rows = np.arange(gh - 1, -1, -1)
    v = (rows + 0.5) * m.scale
    ok = cam.rho(v) > 1 / 80
    rows, v = rows[ok], v[ok]
    if rows.size < 12:
        return None, None
    lo, hi, z = corridor_cols(cam, path, v)
    med = np.array([np.median(d[r, int(np.clip(a / m.scale, 0, gw - 2)):int(np.clip(b / m.scale, 1, gw - 1)) + 1])
                    for r, a, b in zip(rows, lo, hi)])
    rho = 1 / z
    near = (z > 5) & (z < 18) & (rho > rho_road)
    if near.sum() < 10 or np.ptp(rho[near]) < 0.03:
        return None, None
    slope, icpt = np.polyfit(rho[near], med[near], 1)
    if slope <= 0 or np.corrcoef(rho[near], med[near])[0, 1] < 0.97:
        return None, None
    est = (med - icpt) / slope
    # a standing object keeps constant depth while the ground plane recedes
    over = (z > 10) & (est > DEPTH_RATIO * rho)
    run = [i for i in np.flatnonzero(over) if i + 3 < len(est) and over[i:i + 4].all()]
    stand = float(est[run[0]]) if run else None
    far = (z > 20) & (z < 45) & (rho > rho_road)
    dev = float(np.median(est[far] - rho[far])) if far.sum() >= 6 else None
    return stand, dev


def combine(m: RoadMasks, dets: list[Detection], depth: np.ndarray | None, cam: Camera, path: PathEstimate | None,
            optical_range: tuple[float, str] | None, use_detector: bool = True) -> tuple[ClearDistance, float | None]:
    out = ClearDistance()
    rho, conf, row, why = road_end(m, cam, path)
    out.confidence = conf
    obs, who = obstacle_rho(dets, cam, path) if use_detector else (None, None)
    dev = None
    if rho is None:
        # an obstacle right in front may hide the road, and is then the answer
        if obs is not None and obs > 1 / 20:
            out.rho, out.limited_by, out.nearest, out.cues = obs, who.label, who, {who.label: obs}
            if who.box[3] >= 0.985 * cam.img_height:
                # no ground contact in view: a vehicle touching the bumper, or the driver's own arm
                out.reason = "Something covers the bottom of the view and no road is visible. Check the camera position."
            return out, None
        out.reason = why
        return out, None
    out.cues["end of visible road"] = rho
    out.end_row = row
    if obs is not None:
        out.cues[who.label], out.nearest = obs, who
    if depth is not None:
        stand, dev = depth_rho(depth, m, cam, path, rho)
        if stand is not None:
            out.cues["raised object in depth map"] = stand
    if optical_range is not None:
        out.cues[optical_range[1]] = 1 / optical_range[0]
    out.limited_by = max(out.cues, key=out.cues.get)
    out.rho = out.cues[out.limited_by]
    return out, dev

"""Road curvature and horizon from lane lines or road edges.

Model on the ground plane, for each line i:  x = a_i + b z + kappa z^2 / 2
Heading b and curvature kappa are shared by all lines, offsets a_i are not.
Solved by Huber-reweighted least squares.
"""
from __future__ import annotations

from collections import deque
from dataclasses import dataclass

import cv2
import numpy as np

from app.geometry.camera import Camera

Z_MIN, Z_MAX = 5.0, 45.0


@dataclass(frozen=True)
class PathEstimate:
    kappa: float          # 1/m, positive to the right
    heading: float        # rad
    rms: float            # m, lateral residual
    z_extent: float       # m of road the fit covers
    source: str           # "lane lines" | "road edges"

    def x(self, z):
        # the vehicle starts on its own path, so the heading term is not applied to the corridor
        return 0.5 * self.kappa * np.asarray(z, float) ** 2


def _lane_segments(lane: np.ndarray, scale: float, cam: Camera) -> list[np.ndarray]:
    n, lab, stats, _ = cv2.connectedComponentsWithStats(lane.astype(np.uint8), connectivity=8)
    segs = []
    for i in range(1, n):
        if stats[i, cv2.CC_STAT_AREA] < 25:
            continue
        ys, xs = np.nonzero(lab == i)
        rows = np.unique(ys)
        cx = np.bincount(ys, weights=xs)[rows] / np.bincount(ys)[rows]  # centre of the line per row
        wid = np.bincount(ys)[rows]
        keep = wid < 0.12 * lane.shape[1]  # drop horizontal marks such as stop lines
        segs.append(np.stack([(cx[keep] + 0.5) * scale, (rows[keep] + 0.5) * scale], 1))
    return segs


def _edge_segments(road: np.ndarray, scale: float) -> list[np.ndarray]:
    left, right = [], []
    w = road.shape[1]
    for r in range(road.shape[0]):
        idx = np.flatnonzero(road[r])
        if idx.size < 4:
            continue
        if idx[0] > 2:
            left.append((idx[0], r))
        if idx[-1] < w - 3:
            right.append((idx[-1], r))
    return [(np.array(s, float) + 0.5) * scale for s in (left, right) if len(s) >= 6]


def _fit(segs: list[np.ndarray], cam: Camera, source: str, min_extent: float) -> PathEstimate | None:
    xs, zs, ids = [], [], []
    k = 0
    for s in segs:
        rho = cam.rho(s[:, 1])
        ok = (rho > 1 / Z_MAX) & (rho < 1 / Z_MIN)
        if ok.sum() < 5:
            continue
        z = 1 / rho[ok]
        x = cam.lateral(s[ok, 0], z)
        if np.ptp(z) < 4 or np.abs(x).min() > 12:
            continue
        xs.append(x), zs.append(z), ids.append(np.full(z.size, k))
        k += 1
    if not k:
        return None
    x, z, i = np.concatenate(xs), np.concatenate(zs), np.concatenate(ids)
    if np.ptp(z) < min_extent:
        return None
    A = np.zeros((x.size, k + 2))
    A[np.arange(x.size), i] = 1
    A[:, k], A[:, k + 1] = z, 0.5 * z * z
    # pixel noise grows with distance, so weight by 1/z
    w0 = 1 / z
    w = w0.copy()
    for _ in range(12):
        # light ridge on heading and curvature keeps short, near-straight fits stable
        R = np.zeros((2, k + 2))
        R[0, k], R[1, k + 1] = 0.5, 8.0
        sol, *_ = np.linalg.lstsq(np.vstack([A * w[:, None], R]), np.r_[x * w, 0, 0], rcond=None)
        res = np.abs(A @ sol - x)
        s = max(np.median(res), 0.03)
        w = w0 * np.sqrt(np.minimum(1.0, 1.5 * s / np.maximum(res, 1e-9)))
    rms = float(np.sqrt(np.average((A @ sol - x) ** 2, weights=w**2)))
    if rms > 0.8:
        return None
    return PathEstimate(float(sol[k + 1]), float(sol[k]), rms, float(np.ptp(z)), source)


def estimate_path(road: np.ndarray, lane: np.ndarray, scale: float, cam: Camera) -> PathEstimate | None:
    """Curvature from lane lines, falling back to road edges. None when neither fits."""
    p = _fit(_lane_segments(lane, scale, cam), cam, "lane lines", 12.0)
    return p or _fit(_edge_segments(road, scale), cam, "road edges", 15.0)


def horizon_from_lines(lane: np.ndarray, scale: float, cam: Camera) -> float | None:
    """Row where the two lines bounding the vehicle's own lane converge.

    Only the nearest line on each side is used. Lines further out are often kerbs, tram rails or
    merging lanes that are not parallel to the road, and they pulled the estimate up by about
    8 mrad against LiDAR (docs/EXPERIMENTS.md).
    """
    left, right = None, None  # (slope, intercept) of u = m v + c
    for s in _lane_segments(lane, scale, cam):
        near = s[s[:, 1] > cam.horizon + 0.2 * (cam.img_height - cam.horizon)]
        if len(near) < 8 or np.ptp(near[:, 1]) < 0.06 * cam.img_height:
            continue
        m, c = np.polyfit(near[:, 1], near[:, 0], 1)
        if np.abs(np.polyval((m, c), near[:, 1]) - near[:, 0]).mean() >= 0.006 * cam.width:
            continue
        if m < 0 and (left is None or m > left[0]):
            left = (m, c)
        elif m > 0 and (right is None or m < right[0]):
            right = (m, c)
    if left is None or right is None or right[0] - left[0] < 0.5:
        return None
    return float((left[1] - right[1]) / (right[0] - left[0]))


class HorizonTracker:
    """Median-filtered horizon. Rejects values more than `max_deg` from the configured row."""

    def __init__(self, cam: Camera, window: int = 15, min_samples: int = 5, max_deg: float = 4.0):
        self.base, self.hist = cam, deque(maxlen=window)
        self.min_samples, self.max_px = min_samples, cam.f * np.tan(np.radians(max_deg))

    def update(self, row: float | None) -> tuple[Camera, str]:
        if row is not None and abs(row - self.base.horizon) <= self.max_px:
            self.hist.append(row)
        if len(self.hist) >= self.min_samples:
            return self.base.with_horizon(float(np.median(self.hist))), "lane convergence"
        return self.base, "configured"

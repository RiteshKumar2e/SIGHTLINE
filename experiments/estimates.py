"""Turn cached perception into clear-distance and curvature estimates for a named configuration."""
from __future__ import annotations

import pickle
from dataclasses import dataclass

import numpy as np

from common import CACHE, KITTI, RANGE_LIMIT, Frame, Reference, camera, drive_id, frames, reference
from app.geometry.curvature import HorizonTracker, estimate_path, horizon_from_lines
from app.perception.models import unsquash
from app.visibility.clear_distance import ROAD_THR, combine



@dataclass(frozen=True)
class Config:
    name: str
    far_crop: bool = True
    detector: bool = True
    depth: bool = False  # off by default in the application too
    curved: bool = True
    horizon: str = "tracked"  # "tracked" as shipped, "frame" without smoothing, "fixed" as calibrated


FULL = Config("shipped")


@dataclass
class Row:
    frame: Frame
    ref: Reference
    height: float
    rho: float | None
    kappa: float | None
    limited_by: str
    confidence: float

    @property
    def drive(self) -> str:
        return drive_id(self.frame.drive)


_refs: dict = {}
_raw: dict = {}


def rows(cfg: Config, *splits: str) -> list[Row]:
    out, oxts, trackers = [], {}, {}
    for f in frames(*splits):
        key = (f.drive, f.index)
        cam = camera(f.drive[:10])
        if key not in _refs:
            o = oxts.setdefault(f.drive, np.load(KITTI / f.drive / "oxts.npy"))
            _refs[key] = reference(np.load(f.velo), o, f.index, cam)
            raw = pickle.loads((CACHE / f"{f.drive}_{f.index:06d}.pkl").read_bytes())
            for k in ("far", "base"):  # the cache stores the network's own foreground share
                raw[k].road, raw[k].lane = unsquash(raw[k].road), unsquash(raw[k].lane)
            _raw[key] = raw
        r = _raw[key]
        m = r["far"] if cfg.far_crop else r["base"]
        c = cam
        if cfg.horizon != "fixed":
            h = horizon_from_lines(m.lane > 0.5, m.scale, cam)
            t = trackers.setdefault(f.drive, HorizonTracker(cam)) if cfg.horizon == "tracked" else HorizonTracker(cam, 1, 1)
            c, _ = t.update(h)
        p = estimate_path(m.road > ROAD_THR, m.lane > 0.5, m.scale, c)
        cd, _ = combine(m, r["det"] + m.vehicles, r["depth"].astype(np.float32) if cfg.depth else None, c,
                        p if cfg.curved else None, None, cfg.detector)
        out.append(Row(f, _refs[key], cam.height, cd.rho, p.kappa if p else None, cd.limited_by, cd.confidence))
    return out


def informative(r: Row) -> bool:
    """Frames that can confirm or refute an estimate: an exact reference, or verified clear to the LiDAR limit.

    References cut short because the recording or the driven path ends say nothing about the road beyond.
    """
    return r.rho is not None and (not r.ref.censored or r.ref.d >= RANGE_LIMIT - 1)


def scores(rs: list[Row]) -> tuple[np.ndarray, np.ndarray]:
    """Score s = h (rho_true - rho_hat) and the drive of each informative row.

    For "clear to at least 70 m" the score uses rho_true = 1/70, its largest possible value, so the
    margin can only be overstated.
    """
    use = [r for r in rs if informative(r)]
    return np.array([r.height * (1 / r.ref.d - r.rho) for r in use]), np.array([r.drive for r in use])


def is_junction(r: Row) -> bool:
    """Reference path turns more sharply than a 20 m radius: a junction manoeuvre, not a road bend."""
    return r.ref.kappa is not None and abs(r.ref.kappa) > 1 / 20


def kappa_scores(rs: list[Row]) -> tuple[np.ndarray, np.ndarray]:
    use = [r for r in rs if r.kappa is not None and r.ref.kappa is not None and r.ref.speed > 3 and not is_junction(r)]
    return np.array([abs(r.ref.kappa) - abs(r.kappa) for r in use]), np.array([r.drive for r in use])

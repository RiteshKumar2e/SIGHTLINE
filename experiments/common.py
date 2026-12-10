"""KITTI loading and LiDAR-derived reference quantities."""
from __future__ import annotations

import math
import sys
from dataclasses import dataclass
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "experiments" / "reference"))
sys.path.insert(0, str(ROOT / "scripts"))

from app.geometry.camera import Camera  # noqa: E402

KITTI = ROOT / "data" / "kitti"
CACHE = ROOT / "data" / "cache"
RESULTS = ROOT / "experiments" / "results"
CAM_HEIGHT = 1.65   # KITTI sensor setup, cameras above ground
RANGE_LIMIT = 70.0  # m, beyond this LiDAR returns from a car are too sparse to call "clear"
IMU_TO_CAM = 1.1    # m, forward offset

# Recordings by use. "design" fixed the first version, "held_out" tested it and exposed a pitch problem,
# after which both became development data. "confirm" was downloaded later and used once.
# Drive numbers repeat across dates, so ids are MMDD-drive.
SPLITS = {
    "design": {"0926-0015": "road", "0926-0019": "residential", "0926-0022": "residential", "0926-0027": "road",
               "0926-0029": "road", "0926-0032": "road"},
    "held_out": {"0926-0028": "road", "0926-0039": "residential", "0926-0052": "road", "0926-0056": "city",
                 "0926-0059": "city", "0926-0064": "residential", "0926-0070": "road", "0926-0086": "residential",
                 "0926-0087": "residential", "0926-0101": "road", "0929-0004": "road", "0930-0016": "road",
                 "1003-0042": "road", "1003-0047": "road"},
    "confirm": {"0926-0020": "residential", "0926-0023": "residential", "0926-0035": "residential",
                "0926-0061": "residential", "0926-0079": "residential", "0926-0084": "city", "0926-0117": "city",
                "0930-0018": "residential", "0930-0033": "residential", "1003-0027": "residential",
                "1003-0034": "residential"},
}


def drive_id(folder: str) -> str:
    p = folder.split("_")
    return f"{p[1]}{p[2]}-{p[4]}"


@dataclass
class Frame:
    drive: str
    category: str
    index: int
    image: Path
    velo: Path


def camera(date: str) -> Camera:
    for line in (KITTI / date / "calib_cam_to_cam.txt").read_text().splitlines():
        if line.startswith("P_rect_02:"):
            P = np.array([float(x) for x in line.split(":")[1].split()]).reshape(3, 4)
        if line.startswith("S_rect_02:"):
            w, h = (int(float(x)) for x in line.split(":")[1].split())
    return Camera(P[0, 0], P[0, 2], P[1, 2], P[1, 2], CAM_HEIGHT, w, h, assumed=False)


def frames(*splits: str) -> list[Frame]:
    cat = {k: v for n in (splits or SPLITS) for k, v in SPLITS[n].items()}
    out = []
    for d in sorted(KITTI.glob("*_sync")):
        if (i := drive_id(d.name)) in cat:
            out += [Frame(d.name, cat[i], int(v.stem), d / "image" / f"{v.stem}.png", v) for v in sorted((d / "velo").glob("*.npy"))]
    return out


def future_path(oxts: np.ndarray, i: int) -> np.ndarray:
    """(z forward, x right) of the true future trajectory in the current camera frame, metres."""
    lat, lon, yaw = oxts[i:, 0], oxts[i:, 1], oxts[i, 5]
    R, s = 6378137.0, math.cos(math.radians(oxts[0, 0]))
    e = s * R * np.radians(lon - lon[0])
    n = s * R * np.log(np.tan(np.radians(90 + lat) / 2) / np.tan(np.radians(90 + lat[0]) / 2))
    fwd = e * math.cos(yaw) + n * math.sin(yaw)
    left = -e * math.sin(yaw) + n * math.cos(yaw)
    z, x = fwd - IMU_TO_CAM, -left
    keep = np.r_[True, np.diff(np.maximum.accumulate(z)) > 0.05]  # forward-moving part only
    return np.stack([z[keep], x[keep]], 1)


@dataclass
class Reference:
    d: float            # m, true clear distance or the censoring limit
    censored: bool      # True: at least d, exact value unknown
    kind: str           # "obstacle" | "occlusion" | "none"
    kappa: float | None # 1/m from the driven path
    speed: float        # m/s, GPS/IMU


def reference(pts: np.ndarray, oxts: np.ndarray, i: int, cam: Camera) -> Reference:
    path = future_path(oxts, i)
    limit = min(RANGE_LIMIT, float(path[:, 0].max()) if len(path) > 2 else 0.0)
    speed = float(oxts[i, 8])
    kappa = None
    if limit >= 20:
        p = path[(path[:, 0] >= 0) & (path[:, 0] <= 45)]
        if len(p) >= 5:
            A = np.stack([p[:, 0], 0.5 * p[:, 0] ** 2], 1)
            kappa = float(np.linalg.lstsq(A, p[:, 1], rcond=None)[0][1])
    if limit < 5:
        return Reference(limit, True, "none", kappa, speed)
    xp = lambda z: np.interp(z, path[:, 0], path[:, 1])
    z, off = pts[:, 2], pts[:, 0] - xp(pts[:, 2])
    # ground profile along the path: lowest returns per 2 m, linear fit fills the gaps
    g = []
    for a in np.arange(4, limit, 2.0):
        s = (z >= a) & (z < a + 2) & (np.abs(off) < 2)
        if s.sum() >= 4:
            y = np.percentile(pts[s, 1], 90)
            if abs(y - cam.height) < 0.05 * a + 0.35:
                g.append((a + 1, y))
    if len(g) < 3:
        return Reference(0.0, True, "none", kappa, speed)
    g = np.array(g)
    c = np.polyfit(g[:, 0], g[:, 1], 1)
    yg = lambda t: np.where(t <= g[-1, 0], np.interp(t, g[:, 0], g[:, 1]), np.interp(g[-1, 0], g[:, 0], g[:, 1]) + c[0] * (t - g[-1, 0]))
    height = yg(z) - pts[:, 1]
    tall = (np.abs(off) < 1.0) & (height > 0.35 + 0.004 * z) & (height < 1.6) & (z > 4) & (z < limit)
    obs = math.inf
    zs = np.sort(z[tall])
    for k in range(len(zs) - 4):
        if zs[k + 4] - zs[k] < 1.5:
            obs = float(zs[k])
            break
    # line of sight to a 0.3 m high target on the path, tested in the image plane
    u, v = cam.cx + cam.f * pts[:, 0] / z, cam.cy + cam.f * pts[:, 1] / z
    sight, run = math.inf, 0
    for s in np.arange(8.0, limit, 1.0):
        tu, tv = cam.cx + cam.f * xp(s) / s, cam.cy + cam.f * (yg(np.array(s)) - 0.3) / s
        if not 0 <= tu < cam.width:
            blocked = True   # path leaves the image: not visible to this camera
        else:
            blocked = ((np.abs(u - tu) < 5) & (np.abs(v - tv) < 3) & (z < s - 3)).sum() >= 2
        run = run + 1 if blocked else 0
        if run == 3:
            sight = s - 2
            break
    d = min(obs, sight)
    if math.isinf(d):
        return Reference(limit, True, "none", kappa, speed)
    return Reference(d, False, "obstacle" if obs <= sight else "occlusion", kappa, speed)

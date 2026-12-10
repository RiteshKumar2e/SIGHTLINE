"""Road segmentation against KITTI road labels, and behaviour under synthetic fog, night, rain and blur.

    python experiments/tools/fetch_kitti_road.py
    python experiments/conditions.py          writes experiments/results/conditions.json

The degraded images are synthetic and are reported as such. Fog follows Koschmieder's law with flat-ground
depth below the horizon and a fixed 150 m above it, so trees and buildings are fogged only roughly.
"""
from __future__ import annotations

import json
from collections import defaultdict

import cv2
import numpy as np

from common import CAM_HEIGHT, RESULTS, ROOT
from app.core.config import EngineSettings
from app.core.types import Provenance
from app.geometry.camera import Camera
from app.perception.models import ModelBundle
from app.services.pipeline import Analyzer, SpeedInput
from app.visibility.clear_distance import ROAD_THR

DATA = ROOT / "data" / "kitti_road"
SETTINGS = EngineSettings(focal_px=721.54, camera_height_m=CAM_HEIGHT, horizon_frac=0.461, horizon_mode="fixed",
                          camera_calibrated=True, domain_inflation=1.0)
FOG = {"fog, 200 m": 200, "fog, 100 m": 100, "fog, 50 m": 50}


def fog(im, vis, cam):
    """Meteorological visibility `vis` at 5 % contrast: transmission = exp(-3 d / vis)."""
    rho = cam.rho(np.arange(im.shape[0]) + 0.5)
    d = np.where(rho > 1 / 150, 1 / np.maximum(rho, 1e-6), 150.0)
    t = np.exp(-3 * d / vis)[:, None, None]
    return np.clip(im * t + 200 * (1 - t), 0, 255).astype(np.uint8)


def night(im, rng):
    """Dark, with a headlight-shaped patch of light and sensor noise."""
    h, w = im.shape[:2]
    y, x = np.mgrid[0:h, 0:w]
    beam = np.exp(-(((x - w / 2) / (0.28 * w)) ** 2 + ((y - 0.75 * h) / (0.28 * h)) ** 2))[..., None]
    out = im * (0.07 + 0.45 * beam) + rng.normal(0, 6, im.shape)
    return np.clip(out, 0, 255).astype(np.uint8)


def rain(im, rng):
    """Streaks, lower contrast and slight blur."""
    h, w = im.shape[:2]
    layer = np.zeros((h, w), np.uint8)
    for _ in range(900):
        x, y, n = int(rng.integers(0, w)), int(rng.integers(0, h)), int(rng.integers(8, 22))
        cv2.line(layer, (x, y), (x + n // 5, y + n), int(rng.integers(90, 200)), 1)
    base = cv2.GaussianBlur(im, (0, 0), 1.1).astype(float) * 0.75 + 35
    return np.clip(base + cv2.GaussianBlur(layer, (3, 3), 0)[..., None] * 0.6, 0, 255).astype(np.uint8)


def main():
    models, rng = ModelBundle(ROOT / "backend" / "models"), np.random.default_rng(0)
    cond = {"clean": lambda im, c: im, **{k: (lambda im, c, v=v: fog(im, v, c)) for k, v in FOG.items()},
            "night": lambda im, c: night(im, rng), "rain": lambda im, c: rain(im, rng),
            "strong blur": lambda im, c: cv2.GaussianBlur(im, (0, 0), 6)}
    files = sorted((DATA / "gt").glob("*.png"))
    seg, rows = defaultdict(lambda: np.zeros(4)), defaultdict(list)
    for n, g in enumerate(files):
        im, gt = cv2.imread(str(DATA / "image" / g.name)), cv2.imread(str(g))
        road, known = gt[..., 0] > 127, gt[..., 2] > 127  # blue marks road, red marks annotated pixels
        kind = g.name.split("_")[0]
        for name, f in cond.items():
            if name != "clean" and n % 3:  # a third of the images for the synthetic conditions
                continue
            s = SETTINGS.model_copy(update={"light_mode": "night"}) if name == "night" else SETTINGS
            an = Analyzer(models, s, (im.shape[1], im.shape[0]))
            x = f(im, an.cam)
            m = models.get("yolop")(x, an.cam.horizon)
            p = cv2.resize(np.maximum(m.road, m.lane).astype(np.float32), (im.shape[1], im.shape[0])) > ROAD_THR
            c = np.array([(p & road & known).sum(), (p & ~road & known).sum(), (~p & road & known).sum(), 1])
            seg[name] += c
            if name == "clean":
                seg[f"clean, {kind}"] += c
            if n % 3 == 0:
                r = an.frame(x, 0.0, SpeedInput(value_kmh=60, provenance=Provenance.SIMULATED))
                rows[name].append((r.valid, r.recommended_speed.value, r.clear_distance.value, r.fog_range.value, r.haze, r.light))
    out = dict(images=len(files), synthetic_images=len(rows["clean"]), threshold=ROAD_THR, segmentation={}, conditions={})
    for k, (tp, fp, fn, cnt) in seg.items():
        out["segmentation"][k] = dict(images=int(cnt), iou=round(tp / (tp + fp + fn), 3), precision=round(tp / (tp + fp), 3), recall=round(tp / (tp + fn), 3))
    clean = rows["clean"]
    for k, rs in rows.items():
        both = [(a[1], b[1]) for a, b in zip(clean, rs) if a[0] and b[0]]
        d = dict(frames=len(rs), refused=round(float(np.mean([not r[0] for r in rs])), 3),
                 advice_raised_over_2kmh=round(float(np.mean([b > a + 2 for a, b in both])), 3) if both else None,
                 median_advice_kmh=round(float(np.median([r[1] for r in rs])), 1))
        if k in FOG:
            est = [r[3] for r in rs if r[3] is not None]
            d |= dict(true_fog_range_m=FOG[k], fog_range_found=round(len(est) / len(rs), 3),
                      fog_range_median_m=round(float(np.median(est)), 1) if est else None,
                      fog_range_median_abs_err_share=round(float(np.median(np.abs(np.array(est) / FOG[k] - 1))), 3) if est else None)
        out["conditions"][k] = d
    RESULTS.mkdir(parents=True, exist_ok=True)
    (RESULTS / "conditions.json").write_text(json.dumps(out, indent=1))
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()

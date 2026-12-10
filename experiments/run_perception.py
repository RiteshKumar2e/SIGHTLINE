"""Run the perception models once over the KITTI subset and cache their raw outputs."""
from __future__ import annotations

import argparse
import pickle
import time

import cv2
import numpy as np

from common import CACHE, ROOT, camera, frames
from app.perception.models import DepthAnything, YoloxTiny, Yolop

ap = argparse.ArgumentParser()
ap.add_argument("--limit", type=int)
a = ap.parse_args()
CACHE.mkdir(parents=True, exist_ok=True)
folder = ROOT / "backend" / "models"
far, base, det, dep = Yolop(folder), Yolop(folder, far_crop=False), YoloxTiny(folder), DepthAnything(folder)
fs = frames()[: a.limit]
t0 = time.time()
for n, f in enumerate(fs):
    out = CACHE / f"{f.drive}_{f.index:06d}.pkl"
    if out.exists():
        continue
    img, cam = cv2.imread(str(f.image)), camera(f.drive[:10])
    t = time.perf_counter; ts = [t()]
    m1 = far(img, cam.horizon); ts.append(t())
    m0 = base(img, cam.horizon); ts.append(t())
    d = det(img); ts.append(t())
    z = dep(img); ts.append(t())
    for m in (m0, m1):
        m.road, m.lane = m.road.astype(np.float16), m.lane.astype(np.float16)
    out.write_bytes(pickle.dumps(dict(far=m1, base=m0, det=d, depth=z.astype(np.float16), ms=np.diff(ts) * 1000)))
    if n % 50 == 0:
        print(n, len(fs), f"{time.time() - t0:.0f}s", flush=True)
print("done", len(fs))

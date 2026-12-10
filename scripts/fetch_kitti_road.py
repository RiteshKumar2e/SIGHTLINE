"""Fetch part of the KITTI road benchmark training set (images and labels). CC BY-NC-SA 3.0."""
import io
import sys
import zipfile
from pathlib import Path

import numpy as np

from fetch_kitti_subset import HttpFile

OUT = Path(__file__).resolve().parents[1] / "data" / "kitti_road"
N = int(sys.argv[1]) if len(sys.argv) > 1 else 120
with zipfile.ZipFile(io.BufferedReader(HttpFile("https://s3.eu-central-1.amazonaws.com/avg-kitti/data_road.zip"), 1 << 20)) as z:
    gts = sorted(n for n in z.namelist() if "/training/gt_image_2/" in n and "_road_" in n)
    imgs = {Path(n).stem: n for n in z.namelist() if "/training/image_2/" in n and n.endswith(".png")}
    for g in [gts[i] for i in np.unique(np.linspace(0, len(gts) - 1, N).astype(int))]:
        stem = Path(g).stem.replace("_road", "")
        for sub, n in (("gt", g), ("image", imgs[stem])):
            p = OUT / sub / f"{stem}.png"
            p.parent.mkdir(parents=True, exist_ok=True)
            if not p.exists():
                p.write_bytes(z.read(n))
print("done", len(list((OUT / "gt").glob("*.png"))))

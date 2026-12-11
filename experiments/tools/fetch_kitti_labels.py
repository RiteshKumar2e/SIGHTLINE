"""Fetch the object labels (tracklets) of the KITTI recordings that are already on disk. About 15 MB.

    python experiments/tools/fetch_kitti_labels.py
"""
from __future__ import annotations

import io
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

BASE = "https://s3.eu-central-1.amazonaws.com/avg-kitti/raw_data"
KITTI = Path(__file__).resolve().parents[2] / "data" / "kitti"

for d in sorted(KITTI.glob("*_sync")):
    out, name = d / "tracklet_labels.xml", d.name.removesuffix("_sync")
    if out.exists():
        continue
    try:
        with urllib.request.urlopen(f"{BASE}/{name}/{name}_tracklets.zip", timeout=60) as r:
            z = zipfile.ZipFile(io.BytesIO(r.read()))
    except urllib.error.HTTPError as e:
        print(name, "has no labels", e.code)
        continue
    inner = next(n for n in z.namelist() if n.endswith("tracklet_labels.xml"))
    out.write_bytes(z.read(inner))
    print(name, out.stat().st_size)

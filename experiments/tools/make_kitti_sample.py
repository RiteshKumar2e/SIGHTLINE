"""Build the KITTI sample clip with its measured speed and add it to the installed samples. Needs ffmpeg on PATH.

    python experiments/tools/fetch_kitti_subset.py --demo
    python experiments/tools/make_kitti_sample.py
"""
from __future__ import annotations

import csv
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "data" / "samples"
KITTI = ROOT / "data" / "kitti" / "2011_09_26_drive_0028_sync"

def ffmpeg(*args: str) -> None:
    subprocess.run(["ffmpeg", "-v", "error", "-y", *args], check=True)


def kitti() -> dict | None:
    """Image sequence at 10 Hz, with forward speed from the GPS/IMU unit."""
    import numpy as np
    from datetime import datetime
    if len(list((KITTI / "image").glob("*.png"))) < 400:
        print("KITTI clip skipped: run  python experiments/tools/fetch_kitti_subset.py --demo  first")
        return None
    ffmpeg("-framerate", "10", "-i", str(KITTI / "image" / "%010d.png"), "-c:v", "libx264", "-crf", "20", "-pix_fmt", "yuv420p",
           "-vf", "crop=trunc(iw/2)*2:trunc(ih/2)*2", str(OUT / "kitti_0028.mp4"))
    t = [datetime.fromisoformat(x.strip()[:26]) for x in (KITTI / "timestamps.txt").read_text().splitlines() if x.strip()]
    v = np.load(KITTI / "oxts.npy")[:, 8] * 3.6
    with (OUT / "kitti_0028_speed.csv").open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["time_s", "speed_kmh"])
        w.writerows([round(i / 10, 2), round(max(float(s), 0), 2)] for i, s in enumerate(v))
    span = (t[-1] - t[0]).total_seconds()
    print(f"KITTI clip: {len(v)} frames, {span:.1f} s by sensor clock")
    return dict(key="kitti", file="kitti_0028.mp4", speed_log="kitti_0028_speed.csv", title="Rural road with measured speed, KITTI 0028",
                description="Road outside Karlsruhe, Germany. Vehicle speed is the recorded GPS/IMU speed and the camera is calibrated. This recording is part of the calibration data.",
                attribution="Geiger et al., KITTI Vision Benchmark Suite", license="CC BY-NC-SA 3.0",
                source_url="https://www.cvlibs.net/datasets/kitti/raw_data.php", rate_hz=2,
                settings=dict(camera_height_m=1.65, focal_px=721.54, horizon_frac=0.461, domain_inflation=1.0, camera_calibrated=True))


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    item = kitti()
    if item is None:
        return
    listing = OUT / "samples.json"
    others = [s for s in json.loads(listing.read_text(encoding="utf-8")) if s["key"] != "kitti"] if listing.exists() else []
    listing.write_text(json.dumps([item, *others], indent=1, ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    main()

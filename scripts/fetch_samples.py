"""Prepare the sample recordings. Needs ffmpeg on PATH, and data/kitti/..0028 for the KITTI clip.

    python scripts/fetch_samples.py            Wikimedia Commons clips
    python scripts/fetch_samples.py --kitti    also builds the KITTI clip with its measured speed
"""
from __future__ import annotations

import argparse
import csv
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "samples"
AGENT = "generic-research-client/1.0"
KITTI = ROOT / "data" / "kitti" / "2011_09_26_drive_0028_sync"

CLIPS = [
    dict(key="himalaya", file="himalaya_bend.mp4", page="Himalaya_curve_road.webm", cut=(3.5, 21),
         title="Mountain bend, Uttarakhand",
         description="Indian hill road with short views, filmed by hand from inside a vehicle. The camera moves and is uncalibrated, so many frames should be refused.",
         attribution="Shyamal, Wikimedia Commons", license="CC0", simulated_speed_kmh=40, rate_hz=3,
         settings=dict(camera_height_m=1.5, hfov_deg=62, horizon_frac=0.42, posted_limit_kmh=40)),
    dict(key="fog-night", file="fog_night.mp4", page="On_the_Road-_Foggy_Ljubljana.webm", cut=(128, 45),
         title="Night fog, dashcam",
         description="Slovenian city outskirts at night in fog. Shows the headlight assumption and the refusal rules at work.",
         attribution="Renato Lozinšek, Wikimedia Commons", license="CC BY 3.0", simulated_speed_kmh=50, rate_hz=2,
         settings=dict(camera_height_m=1.3, hfov_deg=75, light_mode="night")),
]


def direct_url(page: str) -> str:
    import urllib.parse
    import urllib.request
    q = urllib.parse.urlencode(dict(action="query", titles=f"File:{page}", prop="imageinfo", iiprop="url", format="json"))
    r = urllib.request.Request(f"https://commons.wikimedia.org/w/api.php?{q}", headers={"User-Agent": AGENT})
    pages = json.load(urllib.request.urlopen(r, timeout=60))["query"]["pages"]
    return next(iter(pages.values()))["imageinfo"][0]["url"].split("?")[0]


def download(page: str) -> Path:
    """Fetch the whole original first, resuming after dropped connections. Cutting over HTTP ends early."""
    import http.client
    import time
    import urllib.request
    raw = OUT / "originals" / page
    if raw.exists():
        return raw
    raw.parent.mkdir(exist_ok=True)
    part, url, size = raw.with_suffix(".part"), direct_url(page), None
    for attempt in range(40):
        have = part.stat().st_size if part.exists() else 0
        if size is not None and have >= size:
            part.replace(raw)
            return raw
        try:
            r = urllib.request.Request(url, headers={"User-Agent": AGENT, "Range": f"bytes={have}-"})
            with urllib.request.urlopen(r, timeout=60) as src:
                resumed = src.status == 206
                size = int(src.headers["Content-Range"].split("/")[1] if resumed else src.headers["Content-Length"])
                with part.open("ab" if resumed else "wb") as dst:
                    while chunk := src.read(1 << 18):
                        dst.write(chunk)
        except (OSError, http.client.HTTPException) as e:
            print(f"{page}: {e}; retrying from {part.stat().st_size if part.exists() else 0} bytes")
            time.sleep(min(2 ** attempt, 30))
    raise SystemExit(f"{page}: could not be downloaded")


def ffmpeg(*args: str) -> None:
    subprocess.run(["ffmpeg", "-v", "error", "-y", *args], check=True)


def kitti() -> dict | None:
    """Image sequence at 10 Hz, with forward speed from the GPS/IMU unit."""
    import numpy as np
    from datetime import datetime
    if len(list((KITTI / "image").glob("*.png"))) < 400:
        print("KITTI clip skipped: run  python scripts/fetch_kitti_subset.py --demo  first")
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
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--kitti", action="store_true")
    a = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    items = []
    if a.kitti and (k := kitti()):
        items.append(k)
    for c in CLIPS:
        target = OUT / c["file"]
        if not target.exists() or target.stat().st_size < 50_000:
            start, length = c["cut"]
            ffmpeg("-ss", str(start), "-i", str(download(c["page"])), "-t", str(length), "-an", "-vf", "scale=1280:-2",
                   "-c:v", "libx264", "-crf", "22", "-pix_fmt", "yuv420p", str(target))
            if target.stat().st_size < 50_000:
                target.unlink()
                raise SystemExit(f"{c['file']}: no video was produced")
        items.append({k: v for k, v in c.items() if k not in ("url", "page", "cut")} | dict(source_url=f"https://commons.wikimedia.org/wiki/File:{c['page']}"))
    (OUT / "samples.json").write_text(json.dumps(items, indent=1, ensure_ascii=False), encoding="utf-8")
    print("installed:", ", ".join(i["key"] for i in items))


if __name__ == "__main__":
    main()

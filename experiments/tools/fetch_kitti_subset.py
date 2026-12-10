"""Fetch a small, temporally subsampled part of KITTI raw via HTTP range requests.

KITTI raw is licensed CC BY-NC-SA 3.0 (non-commercial, share-alike, attribution to
Geiger et al.). Nothing fetched here is committed to the repository.

Only the members needed are read from the remote zips: left colour images, OXTS
records and, for subsampled frames, the Velodyne points that fall inside the image.

    python experiments/tools/fetch_kitti_subset.py                # evaluation subset
    python experiments/tools/fetch_kitti_subset.py --demo         # contiguous demo clip
"""
from __future__ import annotations

import argparse
import http.client
import io
import struct
import sys
import time
import urllib.request
import zipfile
import zlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

BASE = "https://s3.eu-central-1.amazonaws.com/avg-kitti/raw_data"
ROOT = Path(__file__).resolve().parents[2] / "data" / "kitti"

# (date, drive). "road" and "residential" recordings plus two city drives.
DRIVES = [
    ("2011_09_26", "0015"), ("2011_09_26", "0027"), ("2011_09_26", "0028"),
    ("2011_09_26", "0029"), ("2011_09_26", "0032"), ("2011_09_26", "0052"),
    ("2011_09_26", "0070"), ("2011_09_26", "0101"), ("2011_09_29", "0004"),
    ("2011_09_30", "0016"), ("2011_10_03", "0042"), ("2011_10_03", "0047"),
    ("2011_09_26", "0019"), ("2011_09_26", "0022"), ("2011_09_26", "0039"),
    ("2011_09_26", "0064"), ("2011_09_26", "0086"), ("2011_09_26", "0087"),
    ("2011_09_26", "0056"), ("2011_09_26", "0059"),
]
# Fetched only after the design was final. Used once, for the confirmation result.
CONFIRM = [
    ("2011_09_26", "0020"), ("2011_09_26", "0023"), ("2011_09_26", "0035"), ("2011_09_26", "0061"),
    ("2011_09_26", "0079"), ("2011_09_26", "0084"), ("2011_09_26", "0117"), ("2011_09_30", "0018"),
    ("2011_09_30", "0033"), ("2011_10_03", "0027"), ("2011_10_03", "0034"),
]
DEMO = ("2011_09_26", "0028")


class HttpFile(io.RawIOBase):
    """Seekable read-only view of a remote file, with a small read-ahead block."""

    def __init__(self, url: str, block: int = 1 << 20):
        self.url, self.block, self.pos = url, block, 0
        with urllib.request.urlopen(urllib.request.Request(url, method="HEAD"), timeout=60) as r:
            self.size = int(r.headers["Content-Length"])
        self.buf, self.buf_at = b"", 0

    def seekable(self): return True
    def readable(self): return True
    def tell(self): return self.pos

    def seek(self, off, whence=0):
        self.pos = off if whence == 0 else (self.pos + off if whence == 1 else self.size + off)
        return self.pos

    def _fetch(self, start: int, length: int) -> bytes:
        end = min(start + length, self.size) - 1
        for attempt in range(6):
            try:
                req = urllib.request.Request(self.url, headers={"Range": f"bytes={start}-{end}"})
                with urllib.request.urlopen(req, timeout=90) as r:
                    return r.read()
            except (OSError, http.client.HTTPException):
                if attempt == 5:
                    raise
                time.sleep(2 ** attempt)
        return b""

    def readinto(self, b):
        n = min(len(b), self.size - self.pos)
        if n <= 0:
            return 0
        lo = self.pos - self.buf_at
        if not (0 <= lo and lo + n <= len(self.buf)):
            self.buf, self.buf_at = self._fetch(self.pos, max(n, self.block)), self.pos
            lo = 0
        b[:n] = self.buf[lo:lo + n]
        self.pos += n
        return n


def calib(date: str) -> dict[str, np.ndarray]:
    dst = ROOT / date
    if not (dst / "calib_cam_to_cam.txt").exists():
        dst.mkdir(parents=True, exist_ok=True)
        raw = urllib.request.urlopen(f"{BASE}/{date}_calib.zip", timeout=60).read()
        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            for n in z.namelist():
                if n.endswith(".txt"):
                    (dst / Path(n).name).write_bytes(z.read(n))
    out = {}
    for f in ("calib_cam_to_cam.txt", "calib_velo_to_cam.txt"):
        for line in (dst / f).read_text().splitlines():
            k, _, v = line.partition(":")
            try:
                out[k] = np.array([float(x) for x in v.split()])
            except ValueError:
                pass
    return out


def velo_to_image_points(raw: bytes, c: dict, w: int, h: int) -> np.ndarray:
    """Velodyne points in rectified cam-2 metres (x right, y down, z forward), in view only."""
    p = np.frombuffer(raw, np.float32).reshape(-1, 4)[:, :3]
    p = p[p[:, 0] > 2]
    cam0 = p @ c["R"].reshape(3, 3).T + c["T"]
    rect = cam0 @ c["R_rect_00"].reshape(3, 3).T
    P = c["P_rect_02"].reshape(3, 4)
    uvw = rect @ P[:, :3].T + P[:, 3]
    u, v = uvw[:, 0] / uvw[:, 2], uvw[:, 1] / uvw[:, 2]
    keep = (uvw[:, 2] > 1) & (u >= 0) & (u < w) & (v >= 0) & (v < h)
    xyz = rect[keep].copy()
    xyz[:, 0] += P[0, 3] / P[0, 0]  # cam0 -> cam2 baseline
    return xyz.astype(np.float32)


def read_small(url: str, infos: list[zipfile.ZipInfo], workers: int = 24) -> list[bytes]:
    """Read many tiny members with one exact range request each, in parallel."""
    f = HttpFile(url)

    def one(i: zipfile.ZipInfo) -> bytes:
        raw = f._fetch(i.header_offset, 30 + len(i.filename) + 200 + i.compress_size)
        n, m = struct.unpack("<HH", raw[26:30])
        body = raw[30 + n + m:30 + n + m + i.compress_size]
        data = zlib.decompress(body, -15) if i.compress_type else body
        if zlib.crc32(data) != i.CRC:
            raise OSError(f"{i.filename}: checksum mismatch")
        return data

    with ThreadPoolExecutor(workers) as ex:
        return list(ex.map(one, infos))


def fetch(date: str, drive: str, per_drive: int, demo: bool) -> str:
    name = f"{date}_drive_{drive}_sync"
    out = ROOT / name
    (out / "image").mkdir(parents=True, exist_ok=True)
    (out / "velo").mkdir(exist_ok=True)
    c = calib(date)
    w, h = (int(x) for x in c["S_rect_02"])
    url = f"{BASE}/{date}_drive_{drive}/{name}.zip"
    with zipfile.ZipFile(io.BufferedReader(HttpFile(url), 1 << 20)) as z:
        root = f"{date}/{name}"
        names = set(z.namelist())
        imgs = sorted(n for n in names if n.startswith(f"{root}/image_02/data/") and n.endswith(".png"))
        ox = sorted(n for n in names if n.startswith(f"{root}/oxts/data/") and n.endswith(".txt"))
        if not (out / "oxts.npy").exists():
            np.save(out / "oxts.npy", np.array([[float(x) for x in t.split()] for t in read_small(url, [z.getinfo(n) for n in ox])]))
            (out / "timestamps.txt").write_bytes(z.read(f"{root}/oxts/timestamps.txt"))
        if demo:
            chosen = imgs
        else:
            # leave the last 4 s out so the true future path is known for each frame
            usable = imgs[: max(1, len(imgs) - 40)]
            chosen = [usable[i] for i in np.unique(np.linspace(0, len(usable) - 1, per_drive).astype(int))]
        for n in chosen:
            stem = Path(n).stem
            if not (out / "image" / f"{stem}.png").exists():
                (out / "image" / f"{stem}.png").write_bytes(z.read(n))
            vn = f"{root}/velodyne_points/data/{stem}.bin"
            if not demo and vn in names and not (out / "velo" / f"{stem}.npy").exists():
                np.save(out / "velo" / f"{stem}.npy", velo_to_image_points(z.read(vn), c, w, h))
    return f"{name}: {len(chosen)} frames"


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--per-drive", type=int, default=24)
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--demo", action="store_true", help="fetch one whole drive (images + OXTS) for the demo video")
    ap.add_argument("--confirm", action="store_true", help="fetch the confirmation recordings")
    a = ap.parse_args()
    jobs = [DEMO] if a.demo else CONFIRM if a.confirm else DRIVES
    failed = 0
    for date in sorted({d for d, _ in jobs}):
        calib(date)  # fetch once up front; concurrent workers then only read it
    with ThreadPoolExecutor(a.workers) as ex:
        futs = {ex.submit(fetch, d, n, a.per_drive, a.demo): (d, n) for d, n in jobs}
        for f, key in futs.items():
            try:
                print(f.result(), flush=True)
            except Exception as e:  # report and continue with other drives
                failed += 1
                print(f"FAILED {key}: {type(e).__name__}: {e}", file=sys.stderr, flush=True)
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())

"""Video probing, decoding and speed logs. Uploaded files are treated as hostile input."""
from __future__ import annotations

import csv
import io
import math
from dataclasses import dataclass
from pathlib import Path
from typing import Iterator

import cv2
import numpy as np

ALLOWED = {".mp4", ".mov", ".avi", ".mkv", ".webm"}
MAX_SIDE = 1920


class VideoError(ValueError):
    """The file cannot be analysed. The message is shown to the user."""


@dataclass(frozen=True)
class VideoInfo:
    width: int
    height: int
    fps: float
    frames: int
    duration_s: float


def looks_like_video(head: bytes) -> bool:
    """Container signature check, so the extension alone is never trusted."""
    return head[4:8] in (b"ftyp", b"moov", b"mdat", b"wide", b"free") or head[:4] == b"\x1aE\xdf\xa3" or \
        (head[:4] == b"RIFF" and head[8:12] == b"AVI ")


def probe(path: Path, max_seconds: float) -> VideoInfo:
    if path.stat().st_size == 0:
        raise VideoError("The file is empty.")
    with path.open("rb") as f:
        if not looks_like_video(f.read(16)):
            raise VideoError("The file is not an MP4, MOV, AVI, MKV or WebM video.")
    cap = cv2.VideoCapture(str(path))
    try:
        ok, frame = cap.read() if cap.isOpened() else (False, None)
        if not ok or frame is None:
            raise VideoError("The video could not be decoded. It may be corrupt or contain no frames.")
        h, w = frame.shape[:2]
        fps = cap.get(cv2.CAP_PROP_FPS)
        n = int(max(cap.get(cv2.CAP_PROP_FRAME_COUNT), 0))
    finally:
        cap.release()
    if not (math.isfinite(fps) and 1 <= fps <= 240):
        raise VideoError("The video reports no usable frame rate.")
    if min(w, h) < 200:
        raise VideoError("The video is smaller than 200 px on one side, which is too small to analyse.")
    if n / fps > max_seconds:
        raise VideoError(f"The video is longer than the {max_seconds:.0f} second limit.")
    return VideoInfo(w, h, float(fps), n, n / fps)


def shrink(frame: np.ndarray) -> np.ndarray:
    s = MAX_SIDE / max(frame.shape[:2])
    return frame if s >= 1 else cv2.resize(frame, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)


def iterate(path: Path, rate_hz: float, start_s: float = 0.0, end_s: float | None = None) -> Iterator[tuple[int, float, np.ndarray]]:
    """Yield (source frame index, time, frame) at about rate_hz without seeking."""
    cap = cv2.VideoCapture(str(path))
    try:
        fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
        due, i = start_s, -1
        while cap.grab():
            i += 1
            t = i / fps
            if end_s is not None and t > end_s:
                break
            if t + 1e-6 < due:
                continue
            ok, frame = cap.retrieve()
            if ok and frame is not None and frame.size:
                yield i, t, shrink(frame)
            due = max(due + 1 / rate_hz, t + 1e-6)
    finally:
        cap.release()


class SpeedLog:
    """CSV with columns time_s,speed_kmh. Gaps stay gaps: nothing is extrapolated."""

    MAX_GAP = 2.0

    def __init__(self, text: str):
        try:
            rows = [(float(r["time_s"]), float(r["speed_kmh"])) for r in csv.DictReader(io.StringIO(text.lstrip("﻿")))]
        except (KeyError, TypeError, ValueError) as e:
            raise VideoError("The speed log must have numeric columns named time_s and speed_kmh.") from e
        if not rows:
            raise VideoError("The speed log has no rows.")
        a = np.array(sorted(rows))
        if not np.isfinite(a).all() or (a[:, 1] < 0).any() or (a[:, 1] > 250).any():
            raise VideoError("The speed log contains values outside 0 to 250 km/h.")
        self.t, self.v = a[:, 0], a[:, 1]

    def at(self, t: float) -> float | None:
        i = int(np.searchsorted(self.t, t))
        if i < len(self.t) and abs(self.t[i] - t) < 1e-6:
            return float(self.v[i])
        if i == 0 or i == len(self.t) or self.t[i] - self.t[i - 1] > self.MAX_GAP:
            return None
        return float(np.interp(t, self.t, self.v))

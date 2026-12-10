"""ONNX Runtime adapters. Each returns plain arrays, so any one can be replaced.

The pipeline depends only on the three small protocols below.
"""
from __future__ import annotations

import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Protocol

import cv2
import numpy as np
import onnxruntime as ort

from app.perception.registry import MODELS, ensure


@dataclass
class RoadMasks:
    road: np.ndarray     # float32 probability, mask resolution
    lane: np.ndarray     # float32 probability, mask resolution
    scale: float         # image px per mask px
    vehicles: list["Detection"]


@dataclass(frozen=True)
class Detection:
    label: str
    score: float
    box: tuple[float, float, float, float]  # x1 y1 x2 y2 in image px


class RoadModel(Protocol):
    def __call__(self, bgr: np.ndarray, horizon: float) -> RoadMasks: ...


class Detector(Protocol):
    def __call__(self, bgr: np.ndarray) -> list[Detection]: ...


class DepthModel(Protocol):
    def __call__(self, bgr: np.ndarray) -> np.ndarray: ...


def _session(path: Path, threads: int, device: str = "auto") -> ort.InferenceSession:
    o = ort.SessionOptions()
    if threads:
        o.intra_op_num_threads = threads
    want = ["CPUExecutionProvider"] if device == "cpu" else ["CUDAExecutionProvider", "CPUExecutionProvider"]
    s = ort.InferenceSession(str(path), o, providers=[p for p in want if p in ort.get_available_providers()])
    if device == "cuda" and s.get_providers()[0] != "CUDAExecutionProvider":
        raise RuntimeError("SIGHTLINE_DEVICE is cuda, but ONNX Runtime could not use the GPU. Install onnxruntime-gpu and its CUDA libraries")
    return s


def _letterbox(img: np.ndarray, size: int) -> tuple[np.ndarray, float]:
    h, w = img.shape[:2]
    r = size / max(h, w)
    out = np.full((size, size, 3), 114, np.uint8)
    rs = cv2.resize(img, (max(1, round(w * r)), max(1, round(h * r))),
                    interpolation=cv2.INTER_AREA if r < 1 else cv2.INTER_LINEAR)
    out[: rs.shape[0], : rs.shape[1]] = rs
    return out, r


def _nms(boxes: np.ndarray, scores: np.ndarray, labels: list[str], thr: float, iou: float) -> list[Detection]:
    if not len(boxes):
        return []
    xywh = np.c_[boxes[:, :2], boxes[:, 2:] - boxes[:, :2]]
    idx = cv2.dnn.NMSBoxes(xywh.tolist(), scores.tolist(), thr, iou)
    return [Detection(labels[i], float(scores[i]), tuple(float(t) for t in boxes[i])) for i in np.array(idx).flatten()]


def unsquash(p: np.ndarray) -> np.ndarray:
    """Undo the exported network's double activation.

    Its heads apply a softmax on top of two sigmoids, so the foreground share is confined to
    [1/(1+e), e/(1+e)] = [0.27, 0.73]. The log-odds recover the sigmoid difference in [-1, 1].
    """
    p = np.clip(p.astype(np.float32), 1e-3, 1 - 1e-3)
    return np.clip((np.log(p / (1 - p)) + 1) / 2, 0.0, 1.0)


class Yolop:
    """Road, lane and vehicle network. Two passes: whole frame, then a crop around the horizon.

    At 320 px the far road is only a few mask rows tall. The crop pass recovers that detail,
    which matters because range error grows with the square of distance.
    """

    SIZE = 320
    MEAN, STD = np.array([0.485, 0.456, 0.406], np.float32), np.array([0.229, 0.224, 0.225], np.float32)

    def __init__(self, folder: Path, threads: int = 0, device: str = "auto", far_crop: bool = True):
        self.s = _session(ensure(MODELS["yolop"], folder), threads, device)
        self.far_crop = far_crop

    def _run(self, bgr: np.ndarray):
        box, r = _letterbox(bgr, self.SIZE)
        x = ((box[:, :, ::-1].astype(np.float32) / 255 - self.MEAN) / self.STD).transpose(2, 0, 1)[None]
        det, road, lane = self.s.run(None, {"images": x})
        h, w = round(bgr.shape[0] * r), round(bgr.shape[1] * r)
        share = lambda t: (t[0, 1] / np.maximum(t[0].sum(0), 1e-6))[:h, :w]
        return det[0], unsquash(share(road)), unsquash(share(lane)), r

    def __call__(self, bgr: np.ndarray, horizon: float, far_crop: bool | None = None) -> RoadMasks:
        H, W = bgr.shape[:2]
        scale = max(1.0, W / 960)  # common mask grid, at most 960 px wide
        gw, gh = round(W / scale), round(H / scale)
        det, road, lane, r = self._run(bgr)
        road = cv2.resize(road, (gw, gh), interpolation=cv2.INTER_LINEAR)
        lane = cv2.resize(lane, (gw, gh), interpolation=cv2.INTER_LINEAR)
        if self.far_crop if far_crop is None else far_crop:
            side = int(min(H, max(self.SIZE, 0.36 * W)))
            x0 = (W - side) // 2
            y0 = int(np.clip(horizon - 0.40 * side, 0, H - side))
            _, rc, lc, _ = self._run(bgr[y0:y0 + side, x0:x0 + side])
            a, b = round(y0 / scale), round(x0 / scale)
            n, m = min(round(side / scale), gh - a), min(round(side / scale), gw - b)
            for full, crop in ((road, rc), (lane, lc)):
                full[a:a + n, b:b + m] = cv2.resize(crop, (m, n), interpolation=cv2.INTER_LINEAR)
        s = det[:, 4] * det[:, 5]
        k = s > 0.35
        c = det[k, :4] / r
        boxes = np.c_[c[:, :2] - c[:, 2:] / 2, c[:, :2] + c[:, 2:] / 2]
        return RoadMasks(road, lane, scale, _nms(boxes, s[k], ["vehicle"] * int(k.sum()), 0.35, 0.45))


COCO_KEEP = {0: "person", 1: "bicycle", 2: "car", 3: "motorcycle", 5: "bus", 7: "truck", 15: "cat", 16: "dog",
             17: "horse", 18: "sheep", 19: "cow", 20: "elephant"}


class YoloxTiny:
    SIZE = 416

    def __init__(self, folder: Path, threads: int = 0, device: str = "auto", threshold: float = 0.35):
        self.s = _session(ensure(MODELS["yolox"], folder), threads, device)
        self.threshold = threshold
        g, st = [], []
        for stride in (8, 16, 32):
            n = self.SIZE // stride
            yy, xx = np.mgrid[:n, :n]
            g.append(np.stack([xx, yy], 2).reshape(-1, 2)), st.append(np.full((n * n, 1), stride))
        self.grid, self.stride = np.concatenate(g), np.concatenate(st)

    def __call__(self, bgr: np.ndarray) -> list[Detection]:
        box, r = _letterbox(bgr, self.SIZE)
        o = self.s.run(None, {self.s.get_inputs()[0].name: box.transpose(2, 0, 1)[None].astype(np.float32)})[0][0]
        xy, wh = (o[:, :2] + self.grid) * self.stride / r, np.exp(o[:, 2:4]) * self.stride / r
        ids = np.array(list(COCO_KEEP))
        sc = o[:, 4:5] * o[:, 5 + ids]
        best = sc.argmax(1)
        s = sc.max(1)
        k = s > self.threshold
        return _nms(np.c_[xy - wh / 2, xy + wh / 2][k], s[k], [COCO_KEEP[ids[b]] for b in best[k]],
                    self.threshold, 0.45)


class DepthAnything:
    """Affine-invariant inverse depth, float32, arbitrary scale, larger is nearer."""

    SIDE = 252

    def __init__(self, folder: Path, threads: int = 0, device: str = "auto"):
        self.s = _session(ensure(MODELS["depth"], folder), threads, device)

    def __call__(self, bgr: np.ndarray) -> np.ndarray:
        h, w = bgr.shape[:2]
        k = self.SIDE / min(h, w)
        hh, ww = 14 * round(h * k / 14), 14 * min(round(w * k / 14), 36)
        x = cv2.resize(bgr, (ww, hh), interpolation=cv2.INTER_AREA)[:, :, ::-1].astype(np.float32) / 255
        x = ((x - Yolop.MEAN) / Yolop.STD).transpose(2, 0, 1)[None]
        return self.s.run(None, {"pixel_values": x})[0][0].astype(np.float32)


class ModelBundle:
    """Lazy, thread-safe holder. Load failures are recorded, never hidden."""

    def __init__(self, folder: Path, threads: int = 0, device: str = "auto"):
        self.folder, self.threads, self.device = folder, threads, device
        self._lock = threading.Lock()
        self._m: dict[str, object] = {}
        self.errors: dict[str, str] = {}

    def get(self, key: str):
        with self._lock:
            if key not in self._m:
                cls = {"yolop": Yolop, "yolox": YoloxTiny, "depth": DepthAnything}[key]
                try:
                    self._m[key] = cls(self.folder, self.threads, self.device)
                    self.errors.pop(key, None)
                except Exception as e:
                    self.errors[key] = f"{type(e).__name__}: {e}"
                    raise RuntimeError(f"model '{key}' is unavailable: {e}") from e
            return self._m[key]

    def provider(self) -> str | None:
        """Where inference really runs. None until a model is loaded."""
        with self._lock:
            m = next(iter(self._m.values()), None)
        return None if m is None else {"CUDAExecutionProvider": "GPU (CUDA)"}.get(m.s.get_providers()[0], "CPU")

    def status(self) -> list[dict]:
        out = []
        for k, s in MODELS.items():
            state = "loaded" if k in self._m else "error" if k in self.errors else \
                "ready" if (self.folder / s.file).exists() else "not downloaded"
            out.append(dict(key=k, file=s.file, license=s.license, trained_on=s.trained_on, role=s.role,
                            caveat=s.caveat, required=s.required, state=state, error=self.errors.get(k)))
        return out

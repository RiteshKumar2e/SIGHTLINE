"""Model provenance, download and integrity checks."""
from __future__ import annotations

import hashlib
import logging
import os
import urllib.request
from dataclasses import dataclass
from pathlib import Path

log = logging.getLogger("sightline.models")


@dataclass(frozen=True)
class ModelSpec:
    key: str
    file: str
    url: str
    sha256: str
    license: str
    trained_on: str
    role: str
    caveat: str
    required: bool


MODELS: dict[str, ModelSpec] = {m.key: m for m in (
    ModelSpec("yolop", "yolop-320-320.onnx", "https://github.com/hustvl/YOLOP/raw/main/weights/yolop-320-320.onnx",
              "86d6e8b6dfdef195c061e9bcad82d9487bb5ee1ac4a1cf9a3dc4736657a07369", "MIT", "BDD100K (United States)",
              "Drivable road, lane lines, vehicles",
              "Not trained on Indian roads. Unpaved shoulders and unmarked roads are outside its training set.", True),
    ModelSpec("yolox", "yolox_tiny.onnx",
              "https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0/yolox_tiny.onnx",
              "427cc366d34e27ff7a03e2899b5e3671425c262ea2291f88bb942bc1cc70b0f7", "Apache-2.0", "COCO 2017",
              "People, animals, two-wheelers, vehicles",
              "COCO has no auto-rickshaw, tractor or cart class.", True),
    ModelSpec("depth", "depth_anything_v2_small_q.onnx",
              "https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/main/onnx/model_quantized.onnx",
              "fcf51f1b230362b28690bb9d1809bf0431f29cad20534e3f589bd7285547f20d", "Apache-2.0",
              "Synthetic images plus 62 M pseudo-labelled web images", "Relative inverse depth, used as a cross-check",
              "Output has no metric scale. It is aligned to the road plane and never reported as a measurement.", False),
)}


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


def ensure(spec: ModelSpec, folder: Path) -> Path:
    """Download if missing, verify the hash, and refuse a file that does not match."""
    path = folder / spec.file
    if not path.exists():
        folder.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".part")
        log.info("downloading %s", spec.file)
        with urllib.request.urlopen(spec.url, timeout=120) as r, tmp.open("wb") as f:
            while chunk := r.read(1 << 20):
                f.write(chunk)
        if sha256(tmp) != spec.sha256:
            tmp.unlink()
            raise RuntimeError(f"{spec.file}: checksum mismatch after download")
        os.replace(tmp, path)
    elif sha256(path) != spec.sha256:
        raise RuntimeError(f"{spec.file}: checksum mismatch, delete the file and run scripts/fetch_models.py")
    return path

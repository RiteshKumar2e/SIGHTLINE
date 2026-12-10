import sys
from pathlib import Path

import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import Deployment  # noqa: E402
from app.geometry.camera import Camera  # noqa: E402
from app.main import create_app  # noqa: E402
from app.perception.models import Detection, RoadMasks  # noqa: E402

W, H = 640, 360


class FakeModels:
    """Deterministic perception. The road reaches `clear` metres on flat ground."""

    def __init__(self, clear=60.0, prob=0.95, objects=(), depth=None, fail=()):
        self.clear, self.prob, self.objects, self.depth, self.fail = clear, prob, list(objects), depth, set(fail)

    def get(self, key):
        if key in self.fail:
            raise RuntimeError(f"model '{key}' is unavailable: test")
        return {"yolop": self._road, "yolox": lambda im: self.objects, "depth": self._depth}[key]

    def _depth(self, im):
        return self.depth if self.depth is not None else np.zeros((84, 140), np.float32)

    def _road(self, im, horizon):
        h, w = im.shape[:2]
        road = np.full((h, w), 0.02, np.float32)
        if self.clear:
            cam = Camera.from_fov(w, h, 70, 1.3)
            for v in range(h):
                rho = float(cam.rho(v + 0.5))
                if rho > 0 and 1 / rho <= self.clear:
                    a, b = cam.col(np.array([-3.5, 3.5]), 1 / rho)
                    road[v, int(max(a, 0)):int(min(b, w))] = self.prob
        return RoadMasks(road, np.zeros_like(road), 1.0, [])

    def status(self):
        return [dict(key="yolop", state="loaded")]


def scene(seed=0):
    """Textured daytime image, so the image-quality gates pass."""
    rng = np.random.default_rng(seed)
    im = np.full((H, W, 3), 120, np.uint8)
    im[: H // 2] = 190
    return np.clip(im + rng.normal(0, 45, im.shape), 0, 255).astype(np.uint8)


def write_video(path, frames=30, fps=10, frame=None):
    vw = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"mp4v"), fps, (W, H))
    for i in range(frames):
        vw.write(scene(i) if frame is None else frame)
    vw.release()
    return path


@pytest.fixture
def video(tmp_path):
    return write_video(tmp_path / "road.mp4")


@pytest.fixture
def make_client(tmp_path):
    clients = []

    def make(models=None, **kw):
        dep = Deployment(_env_file=None, data_dir=tmp_path / "data", samples_dir=tmp_path / "none", model_dir=tmp_path / "m", **kw)
        c = TestClient(create_app(dep, models or FakeModels()))
        c.__enter__()
        clients.append(c)
        return c

    yield make
    for c in clients:
        c.__exit__(None, None, None)


@pytest.fixture
def person():
    return Detection("person", 0.9, (310.0, 170.0, 330.0, 230.0))

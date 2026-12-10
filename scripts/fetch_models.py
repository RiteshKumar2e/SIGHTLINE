"""Download the ONNX models and verify their checksums. About 80 MB."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from app.core.config import Deployment  # noqa: E402
from app.perception.registry import MODELS, ensure  # noqa: E402

folder = Deployment().model_dir
for spec in MODELS.values():
    path = ensure(spec, folder)
    print(f"{spec.file}: ok, {path.stat().st_size / 1e6:.0f} MB, {spec.license}")

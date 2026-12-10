"""Writes the reference outputs that the Node backend is compared with (backend/tests/fixtures/golden.json).

Offline research tool. Running SIGHTLINE does not need it.
"""
import json
import math
import sys
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "experiments" / "reference"))

from app.core.config import EngineSettings  # noqa: E402
from app.core.types import Provenance  # noqa: E402
from app.geometry.camera import Camera  # noqa: E402
from app.perception.models import ModelBundle  # noqa: E402
from app.safety_engine import friction as fr  # noqa: E402
from app.safety_engine.engine import SafetyInputs, classify, recommend  # noqa: E402
from app.safety_engine.stopping import max_speed_for_curvature, max_speed_for_distance, stopping_distance  # noqa: E402
from app.services.pipeline import Analyzer, SpeedInput  # noqa: E402
from app.services.video import iterate  # noqa: E402
from app.uncertainty.conformal import load_margins  # noqa: E402

OUT = ROOT / "backend" / "tests" / "fixtures"
OUT.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(7)
f = lambda x: None if x is None or not math.isfinite(x) else float(x)

stopping = []
for _ in range(60):
    key = str(rng.choice(["irc66", "wet_worn", "loose"]))
    v, d, t, g = float(rng.uniform(0, 40)), float(rng.uniform(0, 250)), float(rng.uniform(.5, 4)), float(rng.uniform(-.25, .2))
    s = fr.resolve(key)
    stopping.append(dict(friction=key, v=v, d=d, t=t, grade=g, mu=s.mu_at(v), stop=f(stopping_distance(v, t, s, g)), speed=max_speed_for_distance(d, t, s, g, 5)))

margins = [dict(alpha=a, inflation=i, variant=k, q_theta=m.q_theta, q_kappa=m.q_kappa, calibrated=m.calibrated)
           for a in (.04, .1, .2, .4) for i in (1.0, 1.5) for k in ("full", "fast") for m in [load_margins(a, i, variant=k)]]

engine = []
for _ in range(60):
    rho = None if rng.random() < .1 else float(rng.uniform(0, .12))
    kappa = None if rng.random() < .2 else float(rng.normal(0, .01))
    v = None if rng.random() < .1 else float(rng.uniform(0, 35))
    x = SafetyInputs(rho, kappa, 1.3, fr.resolve("irc66"), 2.5, float(rng.uniform(-.08, .05)), speed_cap=80 / 3.6)
    r = recommend(x, load_margins(.1, 1.5))
    risk, text = classify(v, r)
    engine.append(dict(rho=rho, kappa=kappa, v=v, grade=x.grade, speed=f(r.speed), point=f(r.speed_point), d_lower=f(r.d_lower), v_sight=f(r.v_sight),
                       v_curve=f(r.v_curve), limiting=r.limiting, reasons=r.reasons, risk=risk.value, text=text))

c = Camera.from_fov(1280, 720, 70, 1.3, .46)
rows = [100, 330, 331.2, 335, 400, 500, 719.5]
camera = dict(f=c.f, rows=rows, rho=c.rho(rows).tolist(), dist=[4, 10, 50], row=c.row([4, 10, 50]).tolist())

bundle = ModelBundle(ROOT / "backend" / "models", 2, "cpu")
samples = json.loads((ROOT / "data" / "samples" / "samples.json").read_text(encoding="utf-8"))
frames = []
for s in samples:
    st = EngineSettings(**s.get("settings", {}))
    an = None
    for n, (i, t, img) in enumerate(iterate(ROOT / "data" / "samples" / s["file"], 1.0, 2.0, 6.5)):
        name = f"{s['key']}_{n}.png"
        folder = ROOT / "data" / "cache" / "golden"
        folder.mkdir(parents=True, exist_ok=True)
        cv2.imwrite(str(folder / name), img)
        an = an or Analyzer(bundle, st, (img.shape[1], img.shape[0]))
        r = an.frame(img, t, SpeedInput(value_kmh=60, provenance=Provenance.SIMULATED), i)
        d = r.model_dump(mode="json")
        d.pop("timings_ms")
        d["overlay"] = dict(road=len(d["overlay"]["road"]), point_row=d["overlay"]["point_row"])
        frames.append(dict(sample=s["key"], settings=s.get("settings", {}), image=name, t=t, index=i, result=d))
(OUT / "golden.json").write_text(json.dumps(dict(stopping=stopping, margins=margins, engine=engine, camera=camera)))
(ROOT / "data" / "cache" / "golden" / "frames.json").write_text(json.dumps(frames))
print(len(frames), "frames;", [(x["image"], x["result"]["valid"], round(x["result"]["clear_distance"]["value"] or 0, 1)) for x in frames])

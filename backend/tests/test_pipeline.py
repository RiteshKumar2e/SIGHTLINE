"""Perception-to-decision behaviour under failure conditions, using deterministic models."""
import cv2
import numpy as np
import pytest

from app.core.config import EngineSettings
from app.core.types import Provenance, RiskState
from app.geometry.camera import Camera
from app.geometry.curvature import HorizonTracker, estimate_path, horizon_from_lines
from app.perception.models import Detection
from app.services.pipeline import Analyzer, SpeedInput
from app.visibility.conditions import assess, fog_visibility
from conftest import H, W, FakeModels, scene

SIM = SpeedInput(value_kmh=60, provenance=Provenance.SIMULATED)


def run(models, img=None, speed=SIM, **kw):
    kw = {"horizon_mode": "fixed", "use_depth": False} | kw
    return Analyzer(models, EngineSettings(**kw), (W, H)).frame(scene() if img is None else img, 0.0, speed)


@pytest.mark.parametrize("clear", [15, 30, 60])
def test_recovers_known_clear_distance(clear):
    r = run(FakeModels(clear))
    assert r.valid and r.clear_distance.value == pytest.approx(clear, rel=0.12)
    assert r.clear_distance.lower < r.clear_distance.value


def test_object_in_path_shortens_distance(person):
    near, free = run(FakeModels(60, objects=[person])), run(FakeModels(60))
    assert near.limiting == "sight distance" and near.clear_distance.value < free.clear_distance.value
    assert near.recommended_speed.value < free.recommended_speed.value
    assert any(o["in_path"] for o in near.objects)


def test_object_beside_the_road_is_ignored():
    side = Detection("cow", 0.9, (20.0, 170.0, 60.0, 230.0))
    assert run(FakeModels(60, objects=[side])).clear_distance.value == run(FakeModels(60)).clear_distance.value


def test_occluded_road_gives_insufficient_not_zero():
    r = run(FakeModels(0))
    assert r.risk is RiskState.INSUFFICIENT and not r.valid and r.is_fallback
    assert r.clear_distance.value is None and r.clear_distance.provenance is Provenance.UNAVAILABLE
    assert r.recommended_speed.value == pytest.approx(30) and r.recommended_speed.provenance is Provenance.ASSUMED


def test_low_confidence_gives_fallback_not_higher_speed():
    good, weak = run(FakeModels(60)), run(FakeModels(60, prob=0.88), min_confidence=0.9)
    assert not weak.valid and weak.is_fallback and "confidence" in weak.reasons[0]
    assert weak.recommended_speed.value <= good.recommended_speed.value


def test_missing_speed_is_not_assessed():
    r = run(FakeModels(60), speed=SpeedInput())
    assert r.speed.value is None and r.stopping_distance.value is None
    assert r.risk is RiskState.INSUFFICIENT and r.valid and r.recommended_speed.value > 0


def test_invalid_or_missing_depth_does_not_break_the_frame():
    ok = run(FakeModels(60))
    for m in (FakeModels(60, depth=np.full((84, 140), np.nan, np.float32)), FakeModels(60, fail=["depth"])):
        r = run(m, use_depth=True)
        assert r.valid and r.clear_distance.value == ok.clear_distance.value
    assert "Depth cross-check is unavailable." in r.reasons


def test_required_model_failure_is_raised():
    with pytest.raises(RuntimeError):
        run(FakeModels(60, fail=["yolop"]))


def test_dark_blurred_and_hazy_frames_are_refused():
    black = np.zeros((H, W, 3), np.uint8)
    assert not run(FakeModels(60), black).valid
    haze = np.full((H, W, 3), 170, np.uint8)
    r = run(FakeModels(60), haze)
    assert not r.valid and r.risk is RiskState.INSUFFICIENT


def test_night_caps_distance_at_the_declared_headlight_range():
    night = (scene() * 0.22).astype(np.uint8)
    night[::3, ::3] = 90  # lane paint and reflectors
    r = run(FakeModels(60), night, night_range_m=25)
    assert r.light == "night" and r.valid and r.clear_distance.value == pytest.approx(25)


def test_bad_frames_are_rejected():
    a = Analyzer(FakeModels(), EngineSettings(), (W, H))
    for bad in (None, np.zeros((0, 0, 3), np.uint8), np.zeros((100, 100, 3), np.uint8)):
        with pytest.raises(ValueError):
            a.frame(bad, 0.0, SIM)


def _road_lines(cam, kappa, offsets=(-1.8, 1.8)):
    lane = np.zeros((cam.img_height, cam.width), np.uint8)
    z = np.linspace(4, 60, 400)
    for o in offsets:
        p = np.stack([cam.col(o + 0.5 * kappa * z**2, z), cam.row(z)], 1)
        cv2.polylines(lane, [p.round().astype(np.int32)], False, 1, 3)
    return lane.astype(bool)


@pytest.mark.parametrize("radius", [60, -120, 400])
def test_curvature_from_known_geometry(radius):
    cam = Camera.from_fov(1280, 720, 70, 1.3)
    p = estimate_path(np.zeros((720, 1280), bool), _road_lines(cam, 1 / radius), 1.0, cam)
    assert p.kappa == pytest.approx(1 / radius, abs=0.003)


def test_horizon_recovered_and_outliers_rejected():
    true = Camera.from_fov(1280, 720, 70, 1.3, 0.46)
    cfg = Camera.from_fov(1280, 720, 70, 1.3, 0.5)
    row = horizon_from_lines(_road_lines(true, 0.0), 1.0, cfg)
    assert row == pytest.approx(true.horizon, abs=4)
    t = HorizonTracker(cfg)
    for _ in range(6):
        cam, src = t.update(row)
    assert src == "lane convergence" and cam.horizon == pytest.approx(row)
    assert HorizonTracker(cfg).update(5.0)[0].horizon == cfg.horizon


def test_fog_range_from_synthetic_koschmieder_profile():
    cam = Camera.from_fov(480, 270, 70, 1.3, 0.4)
    for vis in (40.0, 80.0):
        k = 3.0 / vis
        d = np.array([1 / max(float(cam.rho(v + 0.5)), 1e-9) for v in range(270)])
        prof = 60 * np.exp(-k * d) + 220 * (1 - np.exp(-k * d))
        gray = np.repeat(prof[:, None], 480, 1).astype(np.uint8)
        assert fog_visibility(gray, None, cam, 1.0) == pytest.approx(vis, rel=0.25)


def test_clear_scene_has_no_fog_range():
    assert assess(scene(), Camera.from_fov(W, H, 70, 1.3)).fog_range is None


def test_shaded_road_under_a_bright_sky_is_not_night():
    img = (scene() * 0.15).astype(np.uint8)
    img[:90, 200:440] = 235
    assert run(FakeModels(60), img).light != "night"


def test_object_cut_off_by_the_frame_is_refused_but_still_lowers_the_advice():
    h = scene().shape[0]
    arm = Detection("person", 0.9, (200.0, h - 60.0, 440.0, float(h)))
    r = run(FakeModels(0, objects=[arm]), scene())
    assert not r.valid and r.risk == "insufficient"
    assert r.recommended_speed.value < 5


def test_declared_night_applies_the_headlight_range_to_a_bright_image():
    r = run(FakeModels(60), light_mode="night", night_range_m=30)
    assert r.light == "night" and r.clear_distance.value == pytest.approx(30)

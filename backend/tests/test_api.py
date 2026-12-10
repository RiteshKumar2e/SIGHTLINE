"""API validation, jobs, reports, sign-in and live socket."""
import csv
import io
import time

import cv2
import pytest

from app.services.video import SpeedLog, VideoError, iterate, probe
from conftest import FakeModels, scene, write_video


def send(c, path, name=None, **files):
    return c.post("/api/videos", files={"file": (name or path.name, path.read_bytes(), "video/mp4")} | files)


def finish(c, aid, timeout=30):
    end = time.time() + timeout
    while time.time() < end:
        a = c.get(f"/api/analyses/{aid}").json()
        if a["status"] not in ("queued", "running"):
            return a
        time.sleep(0.05)
    raise AssertionError("analysis did not finish")


def analyse(c, video, **body):
    v = send(c, video).json()
    r = c.post("/api/analyses", json={"video_id": v["id"], "rate_hz": 5} | body)
    assert r.status_code == 202, r.text
    return finish(c, r.json()["id"])


def test_end_to_end_simulated_speed(make_client, video):
    c = make_client()
    a = analyse(c, video, speed_source="simulated", simulated_speed_kmh=70)
    assert a["status"] == "done" and a["progress"] == 1 and a["summary"]["valid_frames"] == a["summary"]["frames"] == 15
    fr = c.get(f"/api/analyses/{a['id']}/frames").json()
    assert [f["seq"] for f in fr] == list(range(15))
    assert fr[0]["speed"] == {"value": 70, "unit": "km/h", "lower": None, "upper": None, "provenance": "simulated", "note": ""}
    assert fr[3]["time_s"] == pytest.approx(0.6, abs=0.05)
    assert c.get(f"/api/analyses/{a['id']}/frames", params={"after": 12}).json()[0]["seq"] == 13
    assert c.get(f"/api/analyses/{a['id']}/frames/0/image").headers["content-type"] == "image/jpeg"


def test_measured_speed_log_keeps_gaps(make_client, video):
    c = make_client()
    log = "time_s,speed_kmh\n0,50\n1,52\n"
    v = send(c, video, speed_log=("s.csv", log, "text/csv")).json()
    assert v["has_speed_log"]
    a = finish(c, c.post("/api/analyses", json={"video_id": v["id"], "rate_hz": 2, "speed_source": "log"}).json()["id"])
    fr = c.get(f"/api/analyses/{a['id']}/frames").json()
    assert fr[0]["speed"]["provenance"] == "measured" and fr[1]["speed"]["value"] == pytest.approx(51, abs=0.3)
    assert fr[-1]["speed"]["value"] is None and fr[-1]["risk"] == "insufficient"


def test_reports(make_client, video):
    c = make_client(FakeModels(0))  # no road visible: everything unknown
    a = analyse(c, video)
    rows = list(csv.DictReader(io.StringIO(c.get(f"/api/analyses/{a['id']}/report.csv").text)))
    assert rows[0]["clear_distance_m"] == "" and rows[0]["speed_kmh"] == "" and rows[0]["risk"] == "insufficient"
    h = c.get(f"/api/analyses/{a['id']}/report.html").text
    assert "risk was not assessed" in h and "not available" in h
    assert c.get(f"/api/analyses/{a['id']}/report.json").json()["analysis"]["summary"]["median_recommended_kmh"] is None
    assert c.get(f"/api/analyses/{a['id']}/report.pdf").status_code == 404


def test_report_escapes_the_file_name(make_client, video):
    c = make_client()
    v = send(c, video, name="<script>x.mp4").json()
    assert "<" not in v["name"]


@pytest.mark.parametrize("name,data,code", [
    ("a.mp4", b"", 422), ("a.mp4", b"not a video at all, really", 422), ("a.exe", b"MZ", 415),
    ("a.mp4", b"\x00\x00\x00\x18ftypmp42" + b"\x00" * 500, 422)])
def test_bad_uploads(make_client, tmp_path, name, data, code):
    c = make_client()
    r = c.post("/api/videos", files={"file": (name, data)})
    assert r.status_code == code and r.json()["detail"]
    d = tmp_path / "data" / "videos"
    assert not d.exists() or not list(d.iterdir())  # nothing left behind


def test_upload_limits(make_client, video):
    c = make_client(max_upload_mb=1)
    big = b"\x00\x00\x00\x18ftypmp42" + b"\x00" * (3 << 20)
    assert c.post("/api/videos", files={"file": ("a.mp4", big)}).status_code == 413
    c = make_client(max_video_seconds=1)
    assert send(c, video).status_code == 422


def test_request_validation(make_client, video):
    c = make_client()
    vid = send(c, video).json()["id"]
    bad = lambda **b: c.post("/api/analyses", json={"video_id": vid} | b).status_code
    assert bad(speed_source="simulated") == 422
    assert bad(speed_source="log") == 422
    assert bad(rate_hz=0) == 422 and bad(start_s=2, end_s=1) == 422 and bad(start_s=99) == 422
    assert bad(video_id="../../etc/passwd") == 422 and bad(video_id="0" * 32) == 404
    assert c.get("/api/analyses/zzz").status_code == 404
    assert c.put("/api/settings", json={"reaction_time_s": -1}).status_code == 422
    assert c.put("/api/settings", json={"friction": "custom"}).status_code == 422


def test_cancel_and_delete(make_client, tmp_path):
    class Slow(FakeModels):
        def _road(self, im, h):
            time.sleep(0.1)
            return super()._road(im, h)
    c = make_client(Slow())
    vid = send(c, write_video(tmp_path / "long.mp4", 120)).json()["id"]
    aid = c.post("/api/analyses", json={"video_id": vid, "rate_hz": 10}).json()["id"]
    t = time.perf_counter()
    assert c.get("/api/health").status_code == 200 and time.perf_counter() - t < 1  # API stays responsive
    assert c.delete(f"/api/analyses/{aid}").status_code == 409
    c.post(f"/api/analyses/{aid}/cancel")
    assert finish(c, aid)["status"] == "cancelled"
    assert c.delete(f"/api/analyses/{aid}").status_code == 204 and c.get(f"/api/analyses/{aid}").status_code == 404


def test_timeout_and_model_failure_are_reported(make_client, video):
    a = analyse(make_client(job_timeout_s=0), video)
    assert a["status"] == "failed" and "limit" in a["error"]
    a = analyse(make_client(FakeModels(fail=["yolop"])), video)
    assert a["status"] == "failed" and "unavailable" in a["error"]


def test_calculator_matches_irc66(make_client):
    c = make_client()
    r = c.post("/api/safe-speed", json={"clear_distance_m": 125, "speed_kmh": 80, "apply_margin": False}).json()
    assert r["stopping_distance_m"] == pytest.approx(128, abs=1.5) and r["provenance"] == "simulated"
    assert r["reaction_distance_m"] + r["braking_distance_m"] == pytest.approx(r["stopping_distance_m"])
    risk = lambda **b: c.post("/api/risk", json=b).json()["risk"]
    assert risk(clear_distance_m=40, speed_kmh=100) == "critical" and risk(clear_distance_m=40) == "insufficient"
    assert c.post("/api/safe-speed", json={"clear_distance_m": 0}).status_code == 422


def test_settings_persist(make_client):
    c = make_client()
    s = c.get("/api/settings").json()["settings"] | {"camera_height_m": 1.5}
    assert c.put("/api/settings", json=s).json()["settings"]["camera_height_m"] == 1.5
    assert c.get("/api/settings").json()["settings"]["camera_height_m"] == 1.5


def test_sign_in(make_client):
    c = make_client(access_key="correct horse")
    assert c.get("/api/analyses").status_code == 401 and c.get("/api/health").status_code == 200
    assert c.post("/api/session", json={"key": "wrong"}).status_code == 401
    c.cookies.set("sightline_session", "9999999999.forged")
    assert c.get("/api/analyses").status_code == 401
    c.cookies.clear()
    assert c.post("/api/session", json={"key": "correct horse"}).status_code == 200
    assert c.get("/api/analyses").status_code == 200


def test_live_socket(make_client):
    c = make_client()
    jpg = cv2.imencode(".jpg", scene())[1].tobytes()
    with c.websocket_connect("/ws/live") as ws:
        ws.send_bytes(jpg)
        assert ws.receive_json()["speed"]["value"] is None
        ws.send_json({"speed_kmh": 60})
        ws.send_bytes(jpg)
        assert ws.receive_json()["speed"]["provenance"] == "simulated"
        ws.send_text("[1]")
        assert "error" in ws.receive_json()
        ws.send_bytes(b"junk")
        assert "error" in ws.receive_json()


def test_foreign_origin_is_refused(make_client):
    c = make_client()
    with pytest.raises(Exception):
        with c.websocket_connect("/ws/live", headers={"origin": "https://evil.example"}) as ws:
            ws.receive_json()


def test_video_sampling_and_speed_log(video):
    assert probe(video, 900).frames == 30
    assert [round(t, 1) for _, t, _ in iterate(video, 2)] == [0, 0.5, 1, 1.5, 2, 2.5]
    for bad in ("", "a,b\n1,2", "time_s,speed_kmh\n0,-5", "time_s,speed_kmh\n0,nan"):
        with pytest.raises(VideoError):
            SpeedLog(bad)
    s = SpeedLog("time_s,speed_kmh\n0,10\n1,20\n9,30")
    assert s.at(0.5) == 15 and s.at(5) is None and s.at(10) is None

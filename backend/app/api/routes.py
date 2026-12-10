"""REST endpoints."""
from __future__ import annotations

import asyncio
import hmac
import json
import logging
import re
import shutil
import uuid
from pathlib import Path

import cv2
import numpy as np
from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, Response, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, PlainTextResponse
from pydantic import BaseModel, Field, ValidationError

from app.api import auth
from app.core.config import EngineSettings
from app.core.types import Provenance
from app.core.units import kmh_to_ms, ms_to_kmh
from app.safety_engine import friction as fr
from app.safety_engine.engine import SafetyInputs, classify, recommend
from app.safety_engine.stopping import stopping_distance
from app.services import report
from app.services.jobs import AnalysisRequest
from app.services.pipeline import Analyzer, SpeedInput
from app.services.store import now
from app.services.video import ALLOWED, SpeedLog, VideoError, probe, shrink
from app.uncertainty.conformal import Margins, load_margins

log = logging.getLogger("sightline.api")
public = APIRouter(prefix="/api")
api = APIRouter(prefix="/api", dependencies=[Depends(auth.require)])
HEX = re.compile(r"^[0-9a-f]{32}$")
MB = 1 << 20


def settings_of(app) -> EngineSettings:
    saved = app.state.store.get_kv("settings")
    try:
        return EngineSettings(**saved) if saved else EngineSettings()
    except ValidationError:  # the schema changed since it was saved
        log.warning("stored settings are no longer valid, using defaults")
        return EngineSettings()


# ---------- session and health (no sign-in needed) ----------
class Login(BaseModel):
    key: str = Field(max_length=200)


@public.get("/session")
def session(request: Request):
    key = request.app.state.dep.access_key
    return {"required": bool(key), "signed_in": auth.valid(key, request.cookies.get(auth.COOKIE))}


@public.post("/session")
async def login(body: Login, request: Request, response: Response):
    key = request.app.state.dep.access_key
    if not key or not hmac.compare_digest(body.key.encode(), key.encode()):
        await asyncio.sleep(0.5)  # slows guessing
        raise HTTPException(401, "That access key is not correct.")
    response.set_cookie(auth.COOKIE, auth.issue(key), max_age=auth.TTL, httponly=True, samesite="strict",
                        secure=request.url.scheme == "https")
    return {"signed_in": True}


@public.delete("/session")
def logout(response: Response):
    response.delete_cookie(auth.COOKIE)
    return {"signed_in": False}


@public.get("/health")
def health(request: Request):
    return {"status": "ok", "models": {m["key"]: m["state"] for m in request.app.state.models.status()}}


# ---------- models, settings ----------
@api.get("/models")
def models(request: Request):
    import onnxruntime as ort
    return {"models": request.app.state.models.status(), "providers": ort.get_available_providers()}


@api.get("/settings")
def get_settings(request: Request):
    s = settings_of(request.app)
    m = load_margins(s.alpha, s.domain_inflation)
    return {"settings": s.model_dump(), "defaults": EngineSettings().model_dump(),
            "schema": EngineSettings.model_json_schema()["properties"],
            "friction": [dict(key=f.key, label=f.label, source=f.source) for f in fr.SCENARIOS.values()],
            "calibration": dict(calibrated=m.calibrated, source=m.source, frames=m.n, q_theta_mrad=m.q_theta * 1e3,
                                q_kappa_per_km=m.q_kappa * 1e3, ceiling_m=m.distance_ceiling(s.camera_height_m))}


@api.put("/settings")
def put_settings(body: EngineSettings, request: Request):
    request.app.state.store.set_kv("settings", body.model_dump())
    return get_settings(request)


# ---------- calculator ----------
class SafeSpeedRequest(BaseModel):
    """Calculation from explicit inputs. No image is involved."""

    clear_distance_m: float = Field(gt=0, le=1000)
    curve_radius_m: float | None = Field(None, gt=0, le=1e6)
    speed_kmh: float | None = Field(None, ge=0, le=200)
    apply_margin: bool = True
    settings: EngineSettings | None = None


def _compute(body: SafeSpeedRequest, request: Request):
    s = body.settings or settings_of(request.app)
    f = fr.resolve(s.friction, s.custom_mu)
    m = load_margins(s.alpha, s.domain_inflation) if body.apply_margin else \
        Margins(1e-9, 0.0, s.alpha, 1.0, False, "no margin requested", 0)
    cap = min(s.speed_ceiling_kmh, s.posted_limit_kmh or 1e9)
    x = SafetyInputs(1 / body.clear_distance_m, 1 / body.curve_radius_m if body.curve_radius_m else 0.0,
                     s.camera_height_m, f, s.reaction_time_s, s.grade, s.standstill_margin_m, s.lateral_friction,
                     s.superelevation, kmh_to_ms(cap), "posted limit" if s.posted_limit_kmh == cap else "configured ceiling")
    return s, f, recommend(x, m)


@api.post("/safe-speed")
def safe_speed(body: SafeSpeedRequest, request: Request):
    s, f, r = _compute(body, request)
    v = None if body.speed_kmh is None else kmh_to_ms(body.speed_kmh)

    def dist(u: float | None) -> float | None:
        d = None if u is None else stopping_distance(u, s.reaction_time_s, f, s.grade)
        return d if d is not None and np.isfinite(d) else None

    k = lambda u: None if u is None else ms_to_kmh(u)
    react = None if v is None else v * s.reaction_time_s
    total = dist(v)
    return dict(provenance=Provenance.SIMULATED, recommended_kmh=k(r.speed), point_kmh=k(r.speed_point),
                sight_kmh=k(r.v_sight), curve_kmh=k(r.v_curve), limiting=r.limiting, credited_distance_m=r.d_lower,
                stopping_distance_m=total, reaction_distance_m=react,
                braking_distance_m=None if total is None else total - react,
                friction=dict(label=f.label, value=f.mu_at(r.speed if v is None else v), source=f.source),
                curve=[dict(speed_kmh=u, distance_m=dist(kmh_to_ms(u))) for u in range(0, 125, 5)])


@api.post("/risk")
def risk(body: SafeSpeedRequest, request: Request):
    _, _, r = _compute(body, request)
    state, text = classify(None if body.speed_kmh is None else kmh_to_ms(body.speed_kmh), r)
    return dict(risk=state, explanation=text, limiting=r.limiting)


# ---------- videos ----------
def _register(request: Request, vid: str, path: Path, name: str, speed_log: str | None, source: str) -> dict:
    info = probe(path, request.app.state.dep.max_video_seconds).__dict__
    if speed_log:
        SpeedLog(speed_log)  # validates
    request.app.state.store.run("INSERT INTO videos VALUES(?,?,?,?,?,?)", vid, name, json.dumps(info), speed_log, source, now())
    return dict(id=vid, name=name, info=info, has_speed_log=bool(speed_log), source=source)


@api.post("/videos", status_code=201)
async def upload(request: Request, file: UploadFile = File(...), speed_log: UploadFile | None = File(None)):
    dep = request.app.state.dep
    ext = Path(file.filename or "").suffix.lower()
    if ext not in ALLOWED:
        raise HTTPException(415, f"Unsupported format. Use {', '.join(sorted(a[1:].upper() for a in ALLOWED))}.")
    vid = uuid.uuid4().hex  # the client's file name never reaches the file system
    folder = dep.data_dir / "videos"
    folder.mkdir(parents=True, exist_ok=True)
    part, path, size = folder / f"{vid}.part", folder / f"{vid}{ext}", 0
    try:
        with part.open("wb") as out:
            while chunk := await file.read(MB):
                size += len(chunk)
                if size > dep.max_upload_mb * MB:
                    raise HTTPException(413, f"The file is larger than {dep.max_upload_mb} MB.")
                await run_in_threadpool(out.write, chunk)
        csv_text = None
        if speed_log is not None:
            raw = await speed_log.read(2 * MB + 1)
            if len(raw) > 2 * MB:
                raise HTTPException(413, "The speed log is larger than 2 MB.")
            csv_text = raw.decode("utf-8", errors="replace")
        part.rename(path)
        name = re.sub(r"[^\w .()-]", "_", Path(file.filename or "video").name)[:120]
        return await run_in_threadpool(_register, request, vid, path, name, csv_text, "upload")
    except VideoError as e:
        path.unlink(missing_ok=True)
        raise HTTPException(422, str(e)) from e
    finally:
        part.unlink(missing_ok=True)


def _samples(request: Request) -> list[dict]:
    f = request.app.state.dep.samples_dir / "samples.json"
    items = json.loads(f.read_text(encoding="utf-8")) if f.exists() else []
    return [i for i in items if (f.parent / i["file"]).exists()]


@api.get("/samples")
def samples(request: Request):
    return _samples(request)


@api.post("/samples/{key}", status_code=201)
def use_sample(key: str, request: Request):
    item = next((i for i in _samples(request) if i["key"] == key), None)
    if not item:
        raise HTTPException(404, "That sample is not installed. Run scripts/fetch_samples.py.")
    dep = request.app.state.dep
    src, vid = dep.samples_dir / item["file"], uuid.uuid4().hex
    (dep.data_dir / "videos").mkdir(parents=True, exist_ok=True)
    dst = dep.data_dir / "videos" / f"{vid}{src.suffix}"
    shutil.copyfile(src, dst)
    csv_text = (src.parent / item["speed_log"]).read_text() if item.get("speed_log") else None
    return _register(request, vid, dst, item["title"], csv_text, "sample") | {"suggested": item.get("settings", {})}


# ---------- analyses ----------
def _analysis(request: Request, aid: str) -> dict:
    a = request.app.state.store.one("SELECT * FROM analyses WHERE id=?", aid) if HEX.match(aid) else None
    if not a:
        raise HTTPException(404, "Analysis not found.")
    return a


@api.post("/analyses", status_code=202)
def start(body: AnalysisRequest, request: Request):
    st = request.app.state
    v = st.store.one("SELECT * FROM videos WHERE id=?", body.video_id)
    if not v or st.jobs.video_path(body.video_id) is None:
        raise HTTPException(404, "Video not found. It may have passed its retention period.")
    if body.speed_source == "log" and not v["speed_log"]:
        raise HTTPException(422, "This video has no speed log. Choose simulation mode or no speed.")
    if body.start_s >= v["info"]["duration_s"] > 0:
        raise HTTPException(422, "The start time is after the end of the video.")
    return {"id": st.jobs.submit(body, v, body.settings or settings_of(request.app))}


@api.get("/analyses")
def history(request: Request, limit: int = 50):
    return request.app.state.store.all("SELECT * FROM analyses ORDER BY created DESC, rowid DESC LIMIT ?", max(1, min(limit, 200)))


@api.get("/analyses/{aid}")
def analysis(aid: str, request: Request):
    return _analysis(request, aid)


@api.post("/analyses/{aid}/cancel")
def cancel(aid: str, request: Request):
    if _analysis(request, aid)["status"] not in ("queued", "running"):
        raise HTTPException(409, "This analysis has already finished.")
    request.app.state.jobs.cancel(aid)
    return {"status": "cancelling"}


@api.delete("/analyses/{aid}", status_code=204)
def remove(aid: str, request: Request):
    if _analysis(request, aid)["status"] in ("queued", "running"):
        raise HTTPException(409, "Cancel the analysis before deleting it.")
    request.app.state.jobs.delete(aid)
    return Response(status_code=204)


@api.get("/analyses/{aid}/frames")
def frames(aid: str, request: Request, after: int = -1):
    _analysis(request, aid)
    rows = request.app.state.store.all("SELECT seq, result FROM frames WHERE analysis_id=? AND seq>? ORDER BY seq", aid, after)
    return [dict(seq=r["seq"], **r["result"]) for r in rows]


@api.get("/analyses/{aid}/frames/{seq}/image")
def frame_image(aid: str, seq: int, request: Request):
    _analysis(request, aid)
    p = request.app.state.jobs.folder(aid) / f"{seq:06d}.jpg"
    if not p.exists():
        raise HTTPException(404, "Frame not found.")
    return FileResponse(p, media_type="image/jpeg", headers={"Cache-Control": "private, max-age=86400"})


@api.get("/analyses/{aid}/report.{fmt}")
def get_report(aid: str, fmt: str, request: Request):
    a = _analysis(request, aid)
    if a["status"] in ("queued", "running"):
        raise HTTPException(409, "The analysis is still running.")
    if fmt not in ("html", "csv", "json"):
        raise HTTPException(404, "Choose html, csv or json.")
    rows = request.app.state.store.all("SELECT seq, result FROM frames WHERE analysis_id=? ORDER BY seq", aid)
    head = {"Content-Disposition": f'attachment; filename="sightline-{aid[:8]}.{fmt}"'}
    if fmt == "json":
        return JSONResponse(dict(analysis=a, frames=rows), headers=head)
    if fmt == "csv":
        return PlainTextResponse(report.to_csv(rows), media_type="text/csv", headers=head)
    return HTMLResponse(report.to_html(a, rows, request.app.state.jobs.folder(aid)), headers=head)


# ---------- single frame ----------
def decode_image(raw: bytes) -> np.ndarray:
    img = cv2.imdecode(np.frombuffer(raw, np.uint8), cv2.IMREAD_COLOR) if raw else None
    if img is None:
        raise HTTPException(422, "The image could not be decoded.")
    if min(img.shape[:2]) < 200:
        raise HTTPException(422, "The image is smaller than 200 px on one side.")
    return shrink(img)


@api.post("/frame")
async def single_frame(request: Request, file: UploadFile = File(...), speed_kmh: float | None = Form(None, ge=0, le=200)):
    raw = await file.read(20 * MB + 1)
    if len(raw) > 20 * MB:
        raise HTTPException(413, "The image is larger than 20 MB.")
    img = decode_image(raw)
    an = Analyzer(request.app.state.models, settings_of(request.app), (img.shape[1], img.shape[0]))
    sp = SpeedInput(value_kmh=speed_kmh, provenance=Provenance.SIMULATED if speed_kmh is not None else Provenance.UNAVAILABLE)
    try:
        return await run_in_threadpool(an.frame, img, 0.0, sp)
    except RuntimeError as e:
        raise HTTPException(503, str(e)) from e

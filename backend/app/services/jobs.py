"""Background analysis. One worker thread: inference already uses every core."""
from __future__ import annotations

import json
import logging
import shutil
import threading
import time
import uuid
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import cv2
from pydantic import BaseModel, Field, model_validator

from app.core.config import Deployment, EngineSettings
from app.core.types import Provenance
from app.perception.models import ModelBundle
from app.services.pipeline import Analyzer, SpeedInput
from app.services.store import Store, now
from app.services.video import SpeedLog, VideoError, iterate

log = logging.getLogger("sightline.jobs")


class AnalysisRequest(BaseModel):
    video_id: str = Field(pattern=r"^[0-9a-f]{32}$")
    rate_hz: float = Field(2.0, ge=0.2, le=15)
    start_s: float = Field(0.0, ge=0)
    end_s: float | None = Field(None, gt=0)
    speed_source: str = Field("none", pattern="^(none|simulated|log)$")
    simulated_speed_kmh: float | None = Field(None, ge=0, le=200)
    settings: EngineSettings | None = None

    @model_validator(mode="after")
    def _check(self):
        if self.speed_source == "simulated" and self.simulated_speed_kmh is None:
            raise ValueError("enter a speed to use simulation mode")
        if self.end_s is not None and self.end_s <= self.start_s:
            raise ValueError("the end time must be after the start time")
        return self


def summarize(results: list) -> dict:
    """Aggregates over frames. Averages use valid frames only and are null when there are none."""
    valid = [r for r in results if r.valid]
    med = lambda xs: sorted(xs)[len(xs) // 2] if xs else None
    worst = None
    order = ["low", "moderate", "high", "critical"]
    rated = [(i, r) for i, r in enumerate(results) if r.risk.value in order]
    if rated:
        worst = max(rated, key=lambda t: (order.index(t[1].risk.value),
                                          (t[1].speed.value or 0) - (t[1].recommended_speed.value or 0)))[0]
    return dict(
        frames=len(results), valid_frames=len(valid), risk_counts=dict(Counter(r.risk.value for r in results)),
        limiting_counts=dict(Counter(r.limiting for r in valid)),
        min_recommended_kmh=min((r.recommended_speed.value for r in results), default=None),
        median_recommended_kmh=med([r.recommended_speed.value for r in valid]),
        median_lower_distance_m=med([r.clear_distance.lower for r in valid]),
        median_ms=med([r.timings_ms["total"] for r in results]), worst_seq=worst)


class JobManager:
    def __init__(self, dep: Deployment, store: Store, models: ModelBundle):
        self.dep, self.store, self.models = dep, store, models
        self.pool = ThreadPoolExecutor(1, thread_name_prefix="analysis")
        self.cancelled: set[str] = set()
        self._l = threading.Lock()

    def folder(self, aid: str) -> Path:
        return self.dep.data_dir / "analyses" / aid

    def video_path(self, vid: str) -> Path | None:
        return next(iter((self.dep.data_dir / "videos").glob(f"{vid}.*")), None)

    def submit(self, req: AnalysisRequest, video: dict, settings: EngineSettings) -> str:
        aid = uuid.uuid4().hex
        body = req.model_dump(exclude={"settings"}) | {"settings": settings.model_dump()}
        self.store.run("INSERT INTO analyses VALUES(?,?,?,?,?,?,?,?,?,?,?)", aid, req.video_id, video["name"], "queued",
                       0.0, None, json.dumps(body), json.dumps(video["info"]), None, now(), None)
        self.pool.submit(self._run, aid, req, video, settings)
        return aid

    def cancel(self, aid: str) -> None:
        with self._l:
            self.cancelled.add(aid)

    def _set(self, aid: str, **kw) -> None:
        self.store.run(f"UPDATE analyses SET {', '.join(f'{k}=?' for k in kw)} WHERE id=?", *kw.values(), aid)

    def _run(self, aid: str, req: AnalysisRequest, video: dict, settings: EngineSettings) -> None:
        results: list = []
        try:
            if aid in self.cancelled:
                raise InterruptedError
            self._set(aid, status="running")
            path = self.video_path(req.video_id)
            if path is None:
                raise VideoError("The uploaded video is no longer available.")
            out = self.folder(aid)
            out.mkdir(parents=True, exist_ok=True)
            speed_log = SpeedLog(video["speed_log"]) if req.speed_source == "log" else None
            end = min(req.end_s or video["info"]["duration_s"], video["info"]["duration_s"])
            deadline = time.monotonic() + self.dep.job_timeout_s
            an = None
            for seq, (idx, t, frame) in enumerate(iterate(path, req.rate_hz, req.start_s, end)):
                if aid in self.cancelled:
                    raise InterruptedError
                if time.monotonic() > deadline:
                    raise TimeoutError
                an = an or Analyzer(self.models, settings, (frame.shape[1], frame.shape[0]))
                v = speed_log.at(t) if speed_log else req.simulated_speed_kmh if req.speed_source == "simulated" else None
                src = Provenance.UNAVAILABLE if v is None else \
                    Provenance.MEASURED if speed_log else Provenance.SIMULATED
                r = an.frame(frame, t, SpeedInput(value_kmh=v, provenance=src), idx)
                cv2.imwrite(str(out / f"{seq:06d}.jpg"), frame, [cv2.IMWRITE_JPEG_QUALITY, 85])
                self.store.run("INSERT INTO frames VALUES(?,?,?)", aid, seq, r.model_dump_json())
                results.append(r)
                self._set(aid, progress=min(0.999, (t - req.start_s) / max(end - req.start_s, 1e-6)))
            if not results:
                raise VideoError("No frames could be read in the selected time range.")
            self._set(aid, status="done", progress=1.0, summary=json.dumps(summarize(results)), finished=now())
        except InterruptedError:
            self._finish_early(aid, "cancelled", "Cancelled by the user.", results)
        except TimeoutError:
            self._finish_early(aid, "failed", f"Stopped after the {self.dep.job_timeout_s:.0f} second limit.", results)
        except VideoError as e:
            self._finish_early(aid, "failed", str(e), results)
        except Exception as e:  # a failed job must not take the worker down
            log.exception("analysis %s failed", aid)
            msg = str(e) if isinstance(e, RuntimeError) else "Internal error during analysis. See the server log."
            self._finish_early(aid, "failed", msg, results)
        finally:
            with self._l:
                self.cancelled.discard(aid)
            self.sweep()

    def _finish_early(self, aid: str, status: str, error: str, results: list) -> None:
        self._set(aid, status=status, error=error, finished=now(),
                  summary=json.dumps(summarize(results)) if results else None)

    def delete(self, aid: str) -> None:
        self.store.run("DELETE FROM frames WHERE analysis_id=?", aid)
        self.store.run("DELETE FROM analyses WHERE id=?", aid)
        shutil.rmtree(self.folder(aid), ignore_errors=True)

    def sweep(self) -> None:
        """Remove abandoned partial uploads, and videos older than the retention period."""
        busy = {r["video_id"] for r in self.store.all("SELECT video_id FROM analyses WHERE status IN ('queued','running')")}
        d = self.dep.data_dir / "videos"
        for p in d.glob("*") if d.exists() else []:
            age_h = (time.time() - p.stat().st_mtime) / 3600
            if p.stem not in busy and age_h > (1 if p.suffix == ".part" else self.dep.upload_retention_h):
                p.unlink(missing_ok=True)

    def close(self) -> None:
        with self._l:
            self.cancelled.update(r["id"] for r in self.store.all("SELECT id FROM analyses WHERE status IN ('queued','running')"))
        self.pool.shutdown(wait=True)

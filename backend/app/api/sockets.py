"""WebSocket endpoints: job progress and live camera."""
from __future__ import annotations

import asyncio
import json
import math
import time

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.concurrency import run_in_threadpool

from app.api import auth
from app.api.routes import MB, decode_image, settings_of
from app.core.types import Provenance
from app.services.pipeline import Analyzer, SpeedInput

sockets = APIRouter()
ACTIVE = ("queued", "running")


@sockets.websocket("/ws/analyses/{aid}")
async def progress(ws: WebSocket, aid: str):
    """Pushes status and the newest frame number until the analysis finishes."""
    if not await auth.accept_ws(ws):
        return
    last = None
    try:
        while True:
            a = await run_in_threadpool(
                ws.app.state.store.one, "SELECT status, progress, error, (SELECT MAX(seq) FROM frames WHERE "
                "analysis_id=analyses.id) AS last_seq FROM analyses WHERE id=?", aid)
            if a is None:
                await ws.close(code=4404)
                return
            if a != last:
                await ws.send_json(a)
                last = a
            if a["status"] not in ACTIVE:
                await ws.close()
                return
            await asyncio.sleep(0.4)
    except (WebSocketDisconnect, RuntimeError):  # the client left
        pass


def _speed(text: str) -> SpeedInput:
    """Raises ValueError for anything that is not null or a number from 0 to 200."""
    body = json.loads(text)
    v = body.get("speed_kmh") if isinstance(body, dict) else "bad"
    if v is None:
        return SpeedInput()
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) or not 0 <= v <= 200:
        raise ValueError
    return SpeedInput(value_kmh=float(v), provenance=Provenance.SIMULATED)


@sockets.websocket("/ws/live")
async def live(ws: WebSocket):
    """Binary JPEG in, FrameResult out, one frame in flight. Text messages set the hypothetical speed."""
    if not await auth.accept_ws(ws):
        return
    st = ws.app.state
    if st.live_lock.locked():
        await ws.send_json({"error": "Another live session is already running."})
        await ws.close()
        return
    an, speed, t0 = None, SpeedInput(), time.monotonic()
    async with st.live_lock:
        try:
            while True:
                msg = await ws.receive()
                if msg["type"] == "websocket.disconnect":
                    return
                try:
                    if msg.get("text") is not None:
                        speed = _speed(msg["text"])
                        continue
                    raw = msg.get("bytes") or b""
                    if len(raw) > 4 * MB:
                        raise HTTPException(413, "The frame is too large.")
                    img = decode_image(raw)
                    if an is None or (an.cam.width, an.cam.img_height) != (img.shape[1], img.shape[0]):
                        an = Analyzer(st.models, settings_of(ws.app), (img.shape[1], img.shape[0]))
                    r = await run_in_threadpool(an.frame, img, time.monotonic() - t0, speed, an.n)
                    await ws.send_text(r.model_dump_json())
                except HTTPException as e:
                    await ws.send_json({"error": e.detail})
                except ValueError:
                    await ws.send_json({"error": "Speed must be between 0 and 200 km/h."})
                except RuntimeError as e:
                    await ws.send_json({"error": str(e)})
        except (WebSocketDisconnect, RuntimeError):
            pass

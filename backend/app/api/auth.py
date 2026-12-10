"""Optional single-key sign-in. Off unless SIGHTLINE_ACCESS_KEY is set."""
from __future__ import annotations

import hashlib
import hmac
import time

from fastapi import HTTPException, Request, WebSocket

COOKIE = "sightline_session"
TTL = 12 * 3600


def _sign(key: str, exp: str) -> str:
    return hmac.new(key.encode(), exp.encode(), hashlib.sha256).hexdigest()


def issue(key: str) -> str:
    exp = str(int(time.time()) + TTL)
    return f"{exp}.{_sign(key, exp)}"


def valid(key: str, token: str | None) -> bool:
    if not key:
        return True
    exp, _, sig = (token or "").partition(".")
    return hmac.compare_digest(sig.encode(), _sign(key, exp).encode()) and exp.isdigit() and int(exp) > time.time()


def require(request: Request) -> None:
    if not valid(request.app.state.dep.access_key, request.cookies.get(COOKIE)):
        raise HTTPException(401, "Sign in to continue.")


async def accept_ws(ws: WebSocket) -> bool:
    """WebSockets are exempt from CORS, so origin and session are checked here."""
    dep = ws.app.state.dep
    origin = ws.headers.get("origin")
    ok_origin = origin is None or origin in dep.origins or origin.split("//")[-1] == ws.headers.get("host")
    if not ok_origin or not valid(dep.access_key, ws.cookies.get(COOKIE)):
        await ws.close(code=4401)
        return False
    await ws.accept()
    return True

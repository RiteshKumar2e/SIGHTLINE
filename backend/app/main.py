"""Application factory. Run with: uvicorn app.main:app --app-dir backend"""
from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from app.api.routes import MB, api, public
from app.api.sockets import sockets
from app.core.config import ROOT, Deployment
from app.perception.models import ModelBundle
from app.services.jobs import JobManager
from app.services.store import Store

log = logging.getLogger("sightline")


def create_app(dep: Deployment | None = None, models: ModelBundle | None = None) -> FastAPI:
    dep = dep or Deployment()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app.state.dep = dep
        app.state.store = Store(dep.data_dir / "sightline.db")
        app.state.models = models or ModelBundle(dep.model_dir, dep.threads)
        app.state.jobs = JobManager(dep, app.state.store, app.state.models)
        app.state.live_lock = asyncio.Lock()
        app.state.jobs.sweep()
        yield
        app.state.jobs.close()
        app.state.store.close()

    app = FastAPI(title="SIGHTLINE", version="0.1.0", lifespan=lifespan,
                  description="Uncertainty-aware safe-speed estimation. Research prototype.")
    app.add_middleware(CORSMiddleware, allow_origins=dep.origins, allow_credentials=True,
                       allow_methods=["GET", "POST", "PUT", "DELETE"], allow_headers=["Content-Type"])

    @app.middleware("http")
    async def early_size_check(request: Request, call_next):
        n = request.headers.get("content-length", "")
        if n.isdigit() and int(n) > (dep.max_upload_mb + 5) * MB:
            return JSONResponse({"detail": f"The file is larger than {dep.max_upload_mb} MB."}, 413)
        return await call_next(request)

    @app.exception_handler(Exception)
    async def unhandled(request: Request, exc: Exception):
        log.exception("unhandled error on %s", request.url.path)
        return JSONResponse({"detail": "Internal error. See the server log."}, 500)

    app.include_router(public)
    app.include_router(api)
    app.include_router(sockets)

    dist = ROOT / "frontend" / "dist"
    if (dist / "index.html").exists():  # production build served from the same origin
        app.mount("/assets", StaticFiles(directory=dist / "assets"), name="assets")

        @app.get("/{path:path}", include_in_schema=False)
        def spa(path: str):
            if path.startswith(("api/", "ws/")):
                return JSONResponse({"detail": "Not found."}, 404)
            f = (dist / path).resolve()
            inside = f.is_relative_to(dist.resolve())
            return FileResponse(f if path and inside and f.is_file() else dist / "index.html")
    return app


app = create_app()

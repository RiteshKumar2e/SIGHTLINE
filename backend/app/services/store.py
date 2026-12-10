"""SQLite persistence for videos, analyses, frames and settings."""
from __future__ import annotations

import json
import sqlite3
import threading
from datetime import datetime, timezone
from pathlib import Path

SCHEMA = """
CREATE TABLE IF NOT EXISTS videos(id TEXT PRIMARY KEY, name TEXT, info TEXT, speed_log TEXT, source TEXT, created TEXT);
CREATE TABLE IF NOT EXISTS analyses(id TEXT PRIMARY KEY, video_id TEXT, name TEXT, status TEXT, progress REAL,
  error TEXT, request TEXT, info TEXT, summary TEXT, created TEXT, finished TEXT);
CREATE TABLE IF NOT EXISTS frames(analysis_id TEXT, seq INTEGER, result TEXT, PRIMARY KEY(analysis_id, seq));
CREATE TABLE IF NOT EXISTS kv(key TEXT PRIMARY KEY, value TEXT);
"""
JSON_COLS = {"info", "request", "summary", "result"}


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


class Store:
    def __init__(self, path: Path):
        path.parent.mkdir(parents=True, exist_ok=True)
        self._c = sqlite3.connect(path, check_same_thread=False)
        self._c.row_factory = sqlite3.Row
        self._l = threading.Lock()
        with self._l:
            self._c.execute("PRAGMA journal_mode=WAL")
            self._c.executescript(SCHEMA)
            # jobs do not survive a restart; say so instead of leaving them "running"
            self._c.execute("UPDATE analyses SET status='failed', error='The server stopped during processing.' "
                            "WHERE status IN ('queued','running')")
            self._c.commit()

    def run(self, sql: str, *args) -> None:
        with self._l:
            self._c.execute(sql, args)
            self._c.commit()

    def all(self, sql: str, *args) -> list[dict]:
        with self._l:
            rows = self._c.execute(sql, args).fetchall()
        return [{k: json.loads(r[k]) if k in JSON_COLS and r[k] else r[k] for k in r.keys()} for r in rows]

    def one(self, sql: str, *args) -> dict | None:
        r = self.all(sql, *args)
        return r[0] if r else None

    def get_kv(self, key: str) -> dict | None:
        r = self.one("SELECT value FROM kv WHERE key=?", key)
        return json.loads(r["value"]) if r else None

    def set_kv(self, key: str, value: dict) -> None:
        self.run("INSERT INTO kv VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", key, json.dumps(value))

    def close(self) -> None:
        with self._l:
            self._c.close()

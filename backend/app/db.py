"""SQLite storage: each brand's latest sale, and the sales we have seen it hold."""

from __future__ import annotations

import json
import sqlite3
import threading
from datetime import datetime, timezone
from typing import Any

from .config import settings

_lock = threading.Lock()
_conn: sqlite3.Connection | None = None

SCHEMA = """
CREATE TABLE IF NOT EXISTS brand_status (
    slug TEXT PRIMARY KEY,
    checked_at TEXT,           -- last successful read of the shop
    tried_at TEXT NOT NULL,    -- last attempt, successful or not
    error TEXT,                -- why the last attempt failed, if it did
    summary TEXT               -- JSON from sales.summarise
);
CREATE TABLE IF NOT EXISTS sale_periods (
    id INTEGER PRIMARY KEY,
    slug TEXT NOT NULL,
    started_at TEXT NOT NULL,  -- when we first saw it (it may have started a little earlier)
    ended_at TEXT,             -- NULL while it is on
    max_off INTEGER NOT NULL,  -- the biggest discount seen during it
    first_check INTEGER NOT NULL DEFAULT 0  -- already on when we first read the shop
);
CREATE INDEX IF NOT EXISTS sale_periods_slug ON sale_periods (slug, started_at);
"""


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def conn() -> sqlite3.Connection:
    global _conn
    if _conn is None:
        settings.db_path.parent.mkdir(parents=True, exist_ok=True)
        _conn = sqlite3.connect(settings.db_path, check_same_thread=False)
        _conn.row_factory = sqlite3.Row
        _conn.executescript(SCHEMA)
    return _conn


def execute(sql: str, params: tuple = ()) -> list[sqlite3.Row]:
    with _lock:
        c = conn()
        rows = c.execute(sql, params).fetchall()
        c.commit()
        return rows


def save_summary(slug: str, summary: dict[str, Any], when: str) -> None:
    execute(
        "INSERT INTO brand_status (slug, checked_at, tried_at, error, summary) VALUES (?, ?, ?, NULL, ?) "
        "ON CONFLICT(slug) DO UPDATE SET checked_at = excluded.checked_at, tried_at = excluded.tried_at, error = NULL, summary = excluded.summary",
        (slug, when, when, json.dumps(summary)),
    )


def save_failure(slug: str, error: str, when: str) -> None:
    """Keeps the last good summary: a shop that is down for an hour still had its sale."""
    execute(
        "INSERT INTO brand_status (slug, tried_at, error) VALUES (?, ?, ?) "
        "ON CONFLICT(slug) DO UPDATE SET tried_at = excluded.tried_at, error = excluded.error",
        (slug, when, error[:300]),
    )


def statuses() -> dict[str, dict[str, Any]]:
    out = {}
    for r in execute("SELECT * FROM brand_status"):
        out[r["slug"]] = {"checked_at": r["checked_at"], "tried_at": r["tried_at"], "error": r["error"], "summary": json.loads(r["summary"]) if r["summary"] else None}
    return out


def record_sale(slug: str, on_sale: bool, max_off: int, when: str) -> None:
    """Opens a sale period when a sale starts, raises its best discount while it runs, closes it when it ends."""
    current = execute("SELECT id, max_off FROM sale_periods WHERE slug = ? AND ended_at IS NULL", (slug,))
    if on_sale and not current:
        first = not execute("SELECT 1 FROM brand_status WHERE slug = ? AND checked_at IS NOT NULL AND checked_at < ?", (slug, when))
        execute("INSERT INTO sale_periods (slug, started_at, max_off, first_check) VALUES (?, ?, ?, ?)", (slug, when, max_off, int(first)))
    elif on_sale:
        execute("UPDATE sale_periods SET max_off = MAX(max_off, ?) WHERE id = ?", (max_off, current[0]["id"]))
    elif current:
        execute("UPDATE sale_periods SET ended_at = ? WHERE id = ?", (when, current[0]["id"]))


def sale_periods(slug: str | None = None, limit: int = 20) -> list[dict[str, Any]]:
    where, params = ("WHERE slug = ?", (slug,)) if slug else ("", ())
    rows = execute(f"SELECT slug, started_at, ended_at, max_off, first_check FROM sale_periods {where} ORDER BY started_at DESC LIMIT ?", (*params, limit))
    return [{**dict(r), "first_check": bool(r["first_check"])} for r in rows]


def current_sales() -> dict[str, dict[str, Any]]:
    rows = execute("SELECT slug, started_at, max_off, first_check FROM sale_periods WHERE ended_at IS NULL")
    return {r["slug"]: {"started_at": r["started_at"], "first_check": bool(r["first_check"])} for r in rows}

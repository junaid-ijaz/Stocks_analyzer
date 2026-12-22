"""SQLite storage: each brand's latest sale, and the sales we have seen it hold."""

from __future__ import annotations

import json
import sqlite3
import threading
from collections.abc import Iterator
from contextlib import contextmanager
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

CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    google_sub TEXT NOT NULL UNIQUE,  -- Google's id for the person: stays the same if their email changes
    email TEXT NOT NULL,
    name TEXT,
    picture TEXT,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,      -- SHA-256 of the cookie's token: a copied database signs no one in
    user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS alerts (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    slug TEXT NOT NULL,
    min_off INTEGER NOT NULL DEFAULT 0,  -- only when the sale reaches this much off; 0: any sale
    token TEXT NOT NULL UNIQUE,          -- for the "stop this alert" link in each email
    created_at TEXT NOT NULL,
    UNIQUE (user_id, slug)
);
CREATE INDEX IF NOT EXISTS alerts_slug ON alerts (slug);
CREATE TABLE IF NOT EXISTS alerts_sent (  -- one email per alert per sale
    alert_id INTEGER NOT NULL REFERENCES alerts (id) ON DELETE CASCADE,
    period_id INTEGER NOT NULL,
    sent_at TEXT NOT NULL,
    PRIMARY KEY (alert_id, period_id)
);
CREATE TABLE IF NOT EXISTS outbox (       -- emails waiting to go, and those gone
    id INTEGER PRIMARY KEY,
    to_addr TEXT NOT NULL,
    subject TEXT NOT NULL,
    text TEXT NOT NULL,
    html TEXT NOT NULL,
    stop_url TEXT,                        -- the email's one-click "stop" link, for mail apps' unsubscribe button
    created_at TEXT NOT NULL,
    sent_at TEXT,
    tries INTEGER NOT NULL DEFAULT 0,
    error TEXT
);

CREATE TABLE IF NOT EXISTS products (       -- every clothing product we've seen, as it is now
    slug TEXT NOT NULL,                       -- the brand
    pid INTEGER NOT NULL,                     -- Shopify's id for the product: stays the same if it is renamed
    handle TEXT NOT NULL,                     -- its address in the shop, and in ours: /p/<slug>/<handle>
    title TEXT NOT NULL,
    image TEXT,
    section TEXT NOT NULL,
    product_type TEXT,
    price REAL NOT NULL,
    was REAL,                                 -- the shop's own original price, when marked down
    available INTEGER NOT NULL,
    first_seen TEXT NOT NULL,
    last_seen TEXT NOT NULL,
    gone_at TEXT,                             -- no longer in the shop (seen missing from a complete read)
    check_status TEXT,                        -- history.check: inflated, honest, unknown; NULL: not reduced
    regular REAL,                             -- what it usually sold for before this markdown, when we know
    PRIMARY KEY (slug, pid)
);
CREATE INDEX IF NOT EXISTS products_handle ON products (slug, handle);
CREATE TABLE IF NOT EXISTS prices (         -- a row each time a product's price changes, and when first seen
    slug TEXT NOT NULL,
    pid INTEGER NOT NULL,
    at TEXT NOT NULL,
    price REAL NOT NULL,
    was REAL
);
CREATE INDEX IF NOT EXISTS prices_product ON prices (slug, pid, at);

CREATE TABLE IF NOT EXISTS product_alerts (    -- "tell me when this drops below Rs X": app/price_alerts.py
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    slug TEXT NOT NULL,
    pid INTEGER NOT NULL,
    target REAL NOT NULL,                     -- tell them when the price is at or below this
    token TEXT NOT NULL UNIQUE,               -- for the "stop this alert" link in each email
    created_at TEXT NOT NULL,
    sent_at TEXT,
    sent_price REAL,                          -- the price we last told them about; NULL: not told since it was last above target
    UNIQUE (user_id, slug, pid)
);
CREATE INDEX IF NOT EXISTS product_alerts_product ON product_alerts (slug, pid);
CREATE TABLE IF NOT EXISTS push_subs (        -- browsers that said yes to notifications: app/push.py
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    endpoint TEXT NOT NULL UNIQUE,            -- the browser's push service address for this device
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at TEXT NOT NULL,
    last_sent TEXT
);
CREATE TABLE IF NOT EXISTS push_outbox (      -- notifications waiting to go, like emails in outbox
    id INTEGER PRIMARY KEY,
    sub_id INTEGER NOT NULL REFERENCES push_subs (id) ON DELETE CASCADE,
    payload TEXT NOT NULL,                    -- JSON: title, body, url, image
    created_at TEXT NOT NULL,
    sent_at TEXT,
    tries INTEGER NOT NULL DEFAULT 0,
    error TEXT
);
CREATE TABLE IF NOT EXISTS app_events (       -- installs and notification choices, for the admin page: app/visits.py
    id INTEGER PRIMARY KEY,
    at TEXT NOT NULL,
    visitor TEXT NOT NULL,
    kind TEXT NOT NULL                        -- visits.EVENTS
);
CREATE INDEX IF NOT EXISTS app_events_at ON app_events (at, kind);
CREATE TABLE IF NOT EXISTS admin_sessions (  -- signed in to the admin page: app/admin.py
    token_hash TEXT PRIMARY KEY,                -- SHA-256 of the cookie's token, as for sessions
    expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS visits (  -- page views for the admin page: app/visits.py
    id INTEGER PRIMARY KEY,
    visitor TEXT NOT NULL,      -- random id kept in the browser: the same person coming back
    session TEXT NOT NULL,      -- random id for one visit: ends after 30 minutes without a page
    at TEXT NOT NULL,
    path TEXT NOT NULL,         -- the page, with its query (never the alert token)
    title TEXT,
    referrer TEXT,              -- the site they came from, on the visit's first page only
    source TEXT,                -- utm_source, when the link had one
    device TEXT NOT NULL,       -- mobile, tablet or desktop
    standalone INTEGER NOT NULL DEFAULT 0  -- 1: opened from the installed app (home screen), not a browser tab
);
CREATE INDEX IF NOT EXISTS visits_at ON visits (at);
CREATE INDEX IF NOT EXISTS visits_session ON visits (session, at);
"""


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def conn() -> sqlite3.Connection:
    global _conn
    if _conn is None:
        settings.db_path.parent.mkdir(parents=True, exist_ok=True)
        _conn = sqlite3.connect(settings.db_path, check_same_thread=False)
        _conn.row_factory = sqlite3.Row
        _conn.execute("PRAGMA foreign_keys = ON")
        _conn.executescript(SCHEMA)
        _add_column(_conn, "visits", "standalone", "INTEGER NOT NULL DEFAULT 0")
    return _conn


def _add_column(c: sqlite3.Connection, table: str, column: str, kind: str) -> None:
    """Brings a database made before a column existed up to date."""
    if column not in {r[1] for r in c.execute(f"PRAGMA table_info({table})")}:
        c.execute(f"ALTER TABLE {table} ADD COLUMN {column} {kind}")
        c.commit()


def execute(sql: str, params: tuple = ()) -> list[sqlite3.Row]:
    with _lock:
        c = conn()
        rows = c.execute(sql, params).fetchall()
        c.commit()
        return rows


@contextmanager
def transaction() -> Iterator[sqlite3.Connection]:
    """Many statements, one commit: a shop's thousands of products are saved together, or not at all."""
    with _lock:
        c = conn()
        try:
            yield c
            c.commit()
        except BaseException:
            c.rollback()
            raise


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


def open_period(slug: str) -> dict[str, Any] | None:
    """The sale on now at this brand, if any."""
    rows = execute("SELECT id, started_at, max_off FROM sale_periods WHERE slug = ? AND ended_at IS NULL", (slug,))
    return dict(rows[0]) if rows else None


def sale_periods(slug: str | None = None, limit: int = 20) -> list[dict[str, Any]]:
    where, params = ("WHERE slug = ?", (slug,)) if slug else ("", ())
    rows = execute(f"SELECT slug, started_at, ended_at, max_off, first_check FROM sale_periods {where} ORDER BY started_at DESC LIMIT ?", (*params, limit))
    return [{**dict(r), "first_check": bool(r["first_check"])} for r in rows]


def current_sales() -> dict[str, dict[str, Any]]:
    rows = execute("SELECT slug, started_at, max_off, first_check FROM sale_periods WHERE ended_at IS NULL")
    return {r["slug"]: {"started_at": r["started_at"], "first_check": bool(r["first_check"])} for r in rows}

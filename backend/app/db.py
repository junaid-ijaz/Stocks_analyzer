"""SQLite storage. Small enough to swap for PostgreSQL later without changing callers."""

from __future__ import annotations

import json
import sqlite3
import threading
from datetime import date, datetime, timedelta, timezone
from typing import Any

from .config import settings

_lock = threading.Lock()
_conn: sqlite3.Connection | None = None

SCHEMA = """
CREATE TABLE IF NOT EXISTS page_cache (
    url TEXT PRIMARY KEY,
    fetched_at TEXT NOT NULL,
    body TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS snapshots (
    symbol TEXT PRIMARY KEY,
    updated_at TEXT NOT NULL,
    sector TEXT,
    data TEXT NOT NULL            -- parsed CompanyPage as JSON
);
CREATE TABLE IF NOT EXISTS prices (
    symbol TEXT NOT NULL,
    day TEXT NOT NULL,
    close REAL,
    volume REAL,
    PRIMARY KEY (symbol, day)
);
CREATE TABLE IF NOT EXISTS fundamentals (
    symbol TEXT PRIMARY KEY,
    data TEXT NOT NULL            -- statements and dividends, see fundamentals.py
);
CREATE TABLE IF NOT EXISTS dividend_letters (
    url TEXT PRIMARY KEY,         -- results letter PDF, read once
    symbol TEXT NOT NULL,
    read_at TEXT NOT NULL,
    data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS insider_filings (
    image TEXT PRIMARY KEY,       -- form's image on PSX, read once
    symbol TEXT NOT NULL,
    filed TEXT NOT NULL,
    pdf TEXT,
    read_at TEXT NOT NULL,
    data TEXT NOT NULL            -- transactions; [] if the form couldn't be read
);
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    google_sub TEXT NOT NULL UNIQUE,  -- Google's permanent id; emails can change
    email TEXT NOT NULL,
    name TEXT NOT NULL,
    email_alerts INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS watchlist (
    user_id INTEGER NOT NULL,
    symbol TEXT NOT NULL,
    added_at TEXT NOT NULL,
    PRIMARY KEY (user_id, symbol)
);
CREATE TABLE IF NOT EXISTS alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    symbol TEXT NOT NULL,
    direction TEXT NOT NULL,      -- 'above' or 'below'
    target REAL NOT NULL,
    created_at TEXT NOT NULL,
    triggered_at TEXT,
    triggered_price REAL,
    seen INTEGER NOT NULL DEFAULT 0,
    emailed INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS holdings (
    user_id INTEGER NOT NULL,
    symbol TEXT NOT NULL,
    shares INTEGER NOT NULL,
    cost REAL,                    -- average price paid per share, if they told us
    added_at TEXT NOT NULL,
    PRIMARY KEY (user_id, symbol)
);
CREATE TABLE IF NOT EXISTS ratings (
    day TEXT NOT NULL,            -- what we said at that day's close; never changed later
    symbol TEXT NOT NULL,
    price REAL NOT NULL,
    fair_value REAL,
    upside_pct REAL,
    label TEXT NOT NULL,
    confidence TEXT,
    health REAL,
    sector TEXT,
    rules INTEGER NOT NULL,       -- track_record.RULES_VERSION
    saved_at TEXT NOT NULL,
    PRIMARY KEY (day, symbol)
);
CREATE TABLE IF NOT EXISTS headlines (
    url TEXT PRIMARY KEY,
    source TEXT NOT NULL,         -- the newspaper
    title TEXT NOT NULL,
    published TEXT NOT NULL       -- UTC
);
CREATE TABLE IF NOT EXISTS news_mood (
    day TEXT PRIMARY KEY,         -- the trading day the call is for (PKT)
    lean TEXT NOT NULL,           -- positive, negative, mixed or quiet
    score REAL NOT NULL,
    counted INTEGER NOT NULL,     -- headlines it was based on
    data TEXT NOT NULL,           -- the reading as shown
    saved_at TEXT NOT NULL,       -- last updated; never after the open
    open_pct REAL,                -- KSE-100 change shortly after the open
    open_ref TEXT,                -- the previous closes it was measured from, to spot holidays
    close_pct REAL,
    judged_at TEXT
);
CREATE TABLE IF NOT EXISTS news_analysis (
    url TEXT PRIMARY KEY,         -- announcement PDF link, unique per item
    symbol TEXT NOT NULL,
    created_at TEXT NOT NULL,
    data TEXT NOT NULL
);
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


def get_cached_page(url: str, max_age_minutes: int) -> str | None:
    cached = get_cached_page_any_age(url)
    if cached is None:
        return None
    body, fetched_at = cached
    age = datetime.now(timezone.utc) - fetched_at
    return body if age.total_seconds() < max_age_minutes * 60 else None


def get_cached_page_any_age(url: str) -> tuple[str, datetime] | None:
    """The stored copy of a page and when it was fetched, however old."""
    rows = execute("SELECT fetched_at, body FROM page_cache WHERE url = ?", (url,))
    return (rows[0]["body"], datetime.fromisoformat(rows[0]["fetched_at"])) if rows else None


def cached_page_time(url: str) -> datetime | None:
    """When the stored copy of a page was fetched, without reading the page itself."""
    rows = execute("SELECT fetched_at FROM page_cache WHERE url = ?", (url,))
    return datetime.fromisoformat(rows[0]["fetched_at"]) if rows else None


# Goes up whenever stored company data changes, so results worked out from it
# can be kept in memory and thrown away the moment they are out of date.
data_version = 0


def bump_data_version() -> None:
    global data_version
    data_version += 1


def put_cached_page(url: str, body: str) -> None:
    execute(
        "INSERT OR REPLACE INTO page_cache (url, fetched_at, body) VALUES (?, ?, ?)",
        (url, now_iso(), body),
    )


def save_snapshot(symbol: str, sector: str | None, data: dict[str, Any]) -> None:
    execute(
        "INSERT OR REPLACE INTO snapshots (symbol, updated_at, sector, data) VALUES (?, ?, ?, ?)",
        (symbol, now_iso(), sector, json.dumps(data)),
    )
    bump_data_version()


def all_snapshots() -> dict[str, dict[str, Any]]:
    rows = execute("SELECT symbol, updated_at, data FROM snapshots")
    out = {}
    for r in rows:
        d = json.loads(r["data"])
        d["_updated_at"] = r["updated_at"]
        out[r["symbol"]] = d
    return out


def save_fundamentals(symbol: str, data: dict[str, Any]) -> None:
    execute("INSERT OR REPLACE INTO fundamentals (symbol, data) VALUES (?, ?)", (symbol, json.dumps(data)))
    bump_data_version()


def get_fundamentals(symbol: str) -> dict[str, Any] | None:
    rows = execute("SELECT data FROM fundamentals WHERE symbol = ?", (symbol,))
    return json.loads(rows[0]["data"]) if rows else None


def all_fundamentals() -> dict[str, dict[str, Any]]:
    return {r["symbol"]: json.loads(r["data"]) for r in execute("SELECT symbol, data FROM fundamentals")}


def trading_day() -> date:
    """Today in Pakistan, or the Friday before when it's a weekend."""
    d = datetime.now(timezone(timedelta(hours=5))).date()
    return d - timedelta(days=max(0, d.weekday() - 4))


def record_price(symbol: str, close: float | None, volume: float | None, day: date | None = None) -> None:
    if close is None:
        return
    execute(
        "INSERT OR REPLACE INTO prices (symbol, day, close, volume) VALUES (?, ?, ?, ?)",
        (symbol, (day or trading_day()).isoformat(), close, volume),
    )


def record_prices(prices: list[tuple[str, float | None, float | None]]) -> None:
    """record_price for a whole index in one transaction."""
    day = trading_day().isoformat()
    with _lock:
        c = conn()
        c.executemany(
            "INSERT OR REPLACE INTO prices (symbol, day, close, volume) VALUES (?, ?, ?, ?)",
            [(s, day, close, vol) for s, close, vol in prices if close is not None],
        )
        c.commit()


def price_history(symbol: str) -> list[dict[str, Any]]:
    rows = execute("SELECT day, close, volume FROM prices WHERE symbol = ? ORDER BY day", (symbol,))
    return [dict(r) for r in rows]


def average_traded(days: int = 20) -> dict[str, float]:
    """Median rupees traded a day over the last `days` trading days we recorded, per symbol."""
    rows = execute(
        "SELECT symbol, close * volume AS value FROM prices WHERE day >= (SELECT MIN(day) FROM (SELECT DISTINCT day FROM prices ORDER BY day DESC LIMIT ?)) AND close IS NOT NULL AND volume IS NOT NULL",
        (days,),
    )
    by: dict[str, list[float]] = {}
    for r in rows:
        by.setdefault(r["symbol"], []).append(r["value"])
    return {s: sorted(v)[len(v) // 2] for s, v in by.items()}


def get_news_analysis(url: str) -> dict[str, Any] | None:
    rows = execute("SELECT data FROM news_analysis WHERE url = ?", (url,))
    return json.loads(rows[0]["data"]) if rows else None


def save_news_analysis(url: str, symbol: str, data: dict[str, Any]) -> None:
    execute(
        "INSERT OR REPLACE INTO news_analysis (url, symbol, created_at, data) VALUES (?, ?, ?, ?)",
        (url, symbol, now_iso(), json.dumps(data)),
    )

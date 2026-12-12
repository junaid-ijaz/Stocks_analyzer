"""Keeps each trading day's ratings, so we can later show how our calls turned out.

Saved once, after the market closes, and never changed afterwards: a track record that can be
edited proves nothing. Always uses the standard required return, not a visitor's own.
"""

from __future__ import annotations

import asyncio
import logging
from datetime import date, datetime, time, timedelta
from typing import Any

from starlette.concurrency import run_in_threadpool

from . import db, psx, service
from .analysis.common import PKT
from .config import settings

log = logging.getLogger(__name__)

# Raise this when the valuation or health rules change, so results can be judged separately.
RULES_VERSION = 2  # 2: backtested formula (careful growth, health gate, new confidence)
CLOSED_AFTER, OPENS = time(17, 0), time(9, 0)
EVERY_SECONDS = 300
MIN_COMPANIES = 100  # fewer means our data isn't loaded yet


def closed_day(now: datetime) -> date | None:
    """The trading day whose closing prices PSX is showing, or None while the market may be open."""
    now = now.astimezone(PKT)
    day = now.date()
    if day.weekday() < 5:
        if now.time() >= CLOSED_AFTER:
            return day
        if now.time() >= OPENS:
            return None
        day -= timedelta(days=1)
    while day.weekday() >= 5:
        day -= timedelta(days=1)
    return day


def save(day: date, rows: list[dict[str, Any]]) -> int:
    """Store one day's ratings. Returns how many, or 0 if there was nothing new to store."""
    d = day.isoformat()
    if db.execute("SELECT 1 FROM ratings WHERE day = ? LIMIT 1", (d,)):
        return 0
    rated = [r for r in rows if r.get("price") and r.get("valuation_label")]
    if len(rated) < MIN_COMPANIES:
        return 0
    before = {r["symbol"]: r["price"] for r in db.execute("SELECT symbol, price FROM ratings WHERE day = (SELECT MAX(day) FROM ratings WHERE day < ?)", (d,))}
    both = [r for r in rated if r["symbol"] in before]
    if both and sum(r["price"] == before[r["symbol"]] for r in both) / len(both) > 0.98:
        return 0  # prices haven't moved: a public holiday
    saved_at = db.now_iso()
    with db._lock:
        c = db.conn()
        with c:  # all or nothing
            c.executemany(
                "INSERT OR IGNORE INTO ratings (day, symbol, price, fair_value, upside_pct, label, confidence, health, sector, rules, saved_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                [(d, r["symbol"], r["price"], r.get("fair_value"), r.get("upside_pct"), r["valuation_label"], r.get("valuation_confidence"), r.get("quality_score"), r.get("sector"), RULES_VERSION, saved_at) for r in rated],
            )
    return len(rated)


async def save_today() -> int:
    day = closed_day(datetime.now(PKT))
    # While companies are still loading, ratings could mix old and new figures.
    if day is None or service.refresh_state["phase"] == "companies" or db.execute("SELECT 1 FROM ratings WHERE day = ? LIMIT 1", (day.isoformat(),)):
        return 0
    market = await service.market_overview("all", settings.cost_of_equity)
    if closed_day(datetime.now(PKT)) != day:
        return 0
    return await run_in_threadpool(save, day, market["stocks"])


async def keep_record() -> None:
    while True:
        try:
            if n := await save_today():
                log.info("saved today's ratings for %d companies", n)
        except Exception as exc:
            log.warning("could not save ratings: %s", exc)
        await asyncio.sleep(EVERY_SECONDS)

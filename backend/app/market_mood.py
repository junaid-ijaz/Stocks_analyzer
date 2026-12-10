"""Keeps the news mood's call for each trading day, and how the market then opened.

The call is updated until the market opens and never changed afterwards, so the score it
earns is honest. Information only: nothing here feeds into fair values or buying prices.
"""

from __future__ import annotations

import asyncio
import json
import logging
from datetime import date, datetime, time
from typing import Any

from starlette.concurrency import run_in_threadpool

from . import db, market_news, psx
from .analysis.common import PKT
from .analysis.market_news import sector_group
from .analysis.news_mood import CLOSED_AFTER, index_change, index_weights, judge, next_session, outlook

log = logging.getLogger(__name__)

EVERY_SECONDS = 300
# PSX opens at 09:30 (09:15 on Fridays); by then the opening move has settled a little.
OPEN_FROM, OPEN_UNTIL, FRIDAY_OPEN_FROM = time(9, 45), time(11, 0), time(9, 30)
SHOW_DAYS = 30


async def index_rows() -> list[dict[str, Any]]:
    """KSE-100 constituents with their weight, today's move and sector group."""
    try:
        rows = await psx.get_index("KSE100")
    except Exception as exc:  # no weights: every story then counts at its floor
        log.warning("could not load the KSE-100: %s", exc)
        return []
    sectors = await run_in_threadpool(lambda: {s: d.get("sector") for s, d in db.all_snapshots().items()})
    return [{"symbol": r.symbol, "weight_pct": r.weight_pct, "change_pct": r.change_pct, "ldcp": r.ldcp, "sector": sector_group(sectors.get(r.symbol))} for r in rows]


def reading(now: datetime, items: list[dict[str, Any]], rows: list[dict[str, Any]]) -> dict[str, Any]:
    session = next_session(now)
    companies, sectors = index_weights(rows)
    return outlook(items, session["since"], companies, sectors)


def fingerprint(rows: list[dict[str, Any]]) -> str:
    """Yesterday's closing prices of the biggest companies: the same on two days means no trading in between."""
    big = sorted(rows, key=lambda r: r.get("weight_pct") or 0, reverse=True)[:10]
    return json.dumps(sorted((r["symbol"], r.get("ldcp")) for r in big))


# ---- storage -----------------------------------------------------------------

def save_call(day: date, found: dict[str, Any]) -> bool:
    """Store (or update) the call for a day, unless that day's market has already opened."""
    d = day.isoformat()
    if db.execute("SELECT 1 FROM news_mood WHERE day = ? AND open_pct IS NOT NULL", (d,)):
        return False
    db.execute(
        "INSERT INTO news_mood (day, lean, score, counted, data, saved_at) VALUES (?, ?, ?, ?, ?, ?) "
        "ON CONFLICT(day) DO UPDATE SET lean = excluded.lean, score = excluded.score, counted = excluded.counted, data = excluded.data, saved_at = excluded.saved_at",
        (d, found["lean"], found["score"], found["counted"], json.dumps(found), db.now_iso()),
    )
    return True


def record_open(day: date, moved: float | None, ref: str) -> str:
    """Note how the market opened. A public holiday (nothing traded since last time) drops the day."""
    d = day.isoformat()
    if moved is None or not db.execute("SELECT 1 FROM news_mood WHERE day = ? AND open_pct IS NULL", (d,)):
        return "skipped"
    before = db.execute("SELECT open_ref FROM news_mood WHERE day < ? AND open_ref IS NOT NULL ORDER BY day DESC LIMIT 1", (d,))
    if before and before[0]["open_ref"] == ref:
        db.execute("DELETE FROM news_mood WHERE day = ?", (d,))
        return "holiday"
    db.execute("UPDATE news_mood SET open_pct = ?, open_ref = ?, judged_at = ? WHERE day = ?", (moved, ref, db.now_iso(), d))
    return "saved"


def record_close(day: date, moved: float | None, ref: str) -> bool:
    """How the day ended, for context; only for the session whose open we recorded."""
    if moved is None:
        return False
    rows = db.execute("SELECT open_ref FROM news_mood WHERE day = ? AND close_pct IS NULL AND open_pct IS NOT NULL", (day.isoformat(),))
    if not rows or rows[0]["open_ref"] != ref:
        return False
    db.execute("UPDATE news_mood SET close_pct = ? WHERE day = ?", (moved, day.isoformat()))
    return True


def saved(day: date) -> dict[str, Any] | None:
    rows = db.execute("SELECT * FROM news_mood WHERE day = ?", (day.isoformat(),))
    if not rows:
        return None
    r = rows[0]
    return {"reading": json.loads(r["data"]), "open_pct": r["open_pct"], "close_pct": r["close_pct"], "result": judge(r["lean"], r["open_pct"])}


def record() -> dict[str, Any]:
    """How often the call was right, judged by the KSE-100's opening move."""
    rows = db.execute("SELECT day, lean, counted, open_pct, close_pct FROM news_mood WHERE open_pct IS NOT NULL ORDER BY day DESC")
    days = [{"day": r["day"], "lean": r["lean"], "counted": r["counted"], "open_pct": r["open_pct"], "close_pct": r["close_pct"], "result": judge(r["lean"], r["open_pct"])} for r in rows]
    first = db.execute("SELECT MIN(day) AS d FROM news_mood")
    return {
        "right": sum(d["result"] == "right" for d in days),
        "scored": sum(d["result"] in ("right", "wrong") for d in days),
        "flat": sum(d["result"] == "flat" for d in days),
        "started": first[0]["d"] if first else None,
        "days": days[:SHOW_DAYS],
    }


# ---- what the page shows -----------------------------------------------------

async def current(now: datetime | None = None) -> dict[str, Any]:
    now = (now or datetime.now(PKT)).astimezone(PKT)
    session = next_session(now)
    out: dict[str, Any] = {
        "target_day": session["target_day"].isoformat(),
        "last_close": session["last_close"].isoformat(),
        "trading": session["trading"],
        "record": await run_in_threadpool(record),
    }
    if session["trading"]:
        # The call was fixed before the open; show it with how the market opened.
        today = await run_in_threadpool(saved, session["target_day"])
        out.update(today or {"reading": None, "open_pct": None, "close_pct": None, "result": None})
        return out
    items = (await run_in_threadpool(market_news.latest))["items"]
    out["reading"] = reading(now, items, await index_rows())
    return out


async def keep_score() -> None:
    while True:
        try:
            await check(datetime.now(PKT))
        except Exception as exc:
            log.warning("could not update the news mood: %s", exc)
        await asyncio.sleep(EVERY_SECONDS)


async def check(now: datetime) -> None:
    now = now.astimezone(PKT)
    session = next_session(now)
    today, t = now.date(), now.time()
    if not session["trading"]:
        items = (await run_in_threadpool(market_news.latest))["items"]
        found = reading(now, items, await index_rows())
        await run_in_threadpool(save_call, session["target_day"], found)
    if today.weekday() >= 5:
        return
    opens_from = FRIDAY_OPEN_FROM if today.weekday() == 4 else OPEN_FROM
    if opens_from <= t < OPEN_UNTIL and await run_in_threadpool(db.execute, "SELECT 1 FROM news_mood WHERE day = ? AND open_pct IS NULL", (today.isoformat(),)):
        rows = await index_rows()
        if (result := await run_in_threadpool(record_open, today, index_change(rows), fingerprint(rows))) != "skipped":
            log.info("news mood: market open for %s %s", today, result)
    if t >= CLOSED_AFTER and await run_in_threadpool(db.execute, "SELECT 1 FROM news_mood WHERE day = ? AND open_pct IS NOT NULL AND close_pct IS NULL", (today.isoformat(),)):
        rows = await index_rows()
        await run_in_threadpool(record_close, today, index_change(rows), fingerprint(rows))

"""Daily price history from Yahoo Finance, which lists PSX stocks as SYMBOL.KA.

This is an unofficial endpoint, so failures are expected: fall back to the
last copy we have, then to the closes this app records itself.
"""

from __future__ import annotations

import json
import logging
from datetime import date, datetime, timezone
from typing import Any

import httpx

from . import db
from .config import settings

log = logging.getLogger(__name__)

URL = "https://query1.finance.yahoo.com/v8/finance/chart/{symbol}.KA?range=5y&interval=1d&events=div%2Csplit"
CACHE_MINUTES = 6 * 60
ANY_AGE = 10 * 365 * 24 * 60


def parse_chart(body: str) -> list[dict[str, Any]]:
    """Yahoo chart JSON -> one candle per trading day, oldest first."""
    result = (json.loads(body).get("chart") or {}).get("result") or []
    if not result:
        return []
    r = result[0]
    offset = r["meta"].get("gmtoffset", 18000)
    q = r["indicators"]["quote"][0]
    days: dict[str, dict[str, Any]] = {}
    columns = [q.get(k) or [] for k in ("open", "high", "low", "close", "volume")]
    stamps = r.get("timestamp") or []
    # Yahoo's "adjclose" also counts dividends, so it gives total returns.
    adj = ((r["indicators"].get("adjclose") or [{}])[0].get("adjclose")) or [None] * len(stamps)
    for ts, o, h, lo, c, v, a in zip(stamps, *columns, adj):
        if not c or c <= 0:  # holidays come back as nulls
            continue
        if not v and o == h == lo == c:  # ...or as the previous close repeated, with no trades
            continue
        o = o if o and o > 0 else c
        day = datetime.fromtimestamp(ts + offset, timezone.utc).date().isoformat()
        days[day] = {
            "time": day,
            "open": round(o, 2),
            "high": round(max(x for x in (h, o, c) if x), 2),
            "low": round(min(x for x in (lo, o, c) if x and x > 0), 2),
            "close": round(c, 2),
            "volume": v or 0,
            "adj": a,
        }
    splits = ((r.get("events") or {}).get("splits") or {}).values()
    ratios = [s["numerator"] / s["denominator"] for s in splits if s.get("numerator") and s.get("denominator")]
    return repair_splits([days[d] for d in sorted(days)], ratios)


def repair_splits(candles: list[dict[str, Any]], splits: list[float]) -> list[dict[str, Any]]:
    """Yahoo sometimes leaves prices before a PSX split unadjusted, or switches back and forth.

    PSX limits daily moves to about 10%, so bigger jumps aren't real trading.
    They're smoothed only if together they add up to a split Yahoo lists.
    """
    factor, total = [1.0] * len(candles), 1.0
    for i in range(len(candles) - 1, 0, -1):
        a, b = candles[i - 1], candles[i]
        step = a["close"] / b["close"]
        days_apart = (date.fromisoformat(b["time"]) - date.fromisoformat(a["time"])).days
        if days_apart <= 7 and not 0.65 < step < 1.5:
            total *= 1 / (round(2 * step) / 2) if step > 1 else round(2 / step) / 2
        factor[i - 1] = total
    products = {1.0}
    for s in splits:
        products |= {p * s for p in products}
    if total == 1 or not any(abs(1 / total / p - 1) < 0.02 for p in products):
        return candles
    for c, f in zip(candles, factor):
        if f != 1:
            for k in ("open", "high", "low", "close", "adj"):
                if c[k]:
                    c[k] = round(c[k] * f, 2)
            c["volume"] = c["volume"] / f
    return candles


def parse_dividends(body: str) -> list[dict[str, Any]]:
    """Cash dividends per share by ex-date, adjusted for later splits and bonus shares."""
    result = (json.loads(body).get("chart") or {}).get("result") or []
    if not result:
        return []
    offset = result[0]["meta"].get("gmtoffset", 18000)
    events = ((result[0].get("events") or {}).get("dividends") or {}).values()
    return sorted(
        ({"date": datetime.fromtimestamp(e["date"] + offset, timezone.utc).date().isoformat(), "amount": e["amount"]} for e in events),
        key=lambda d: d["date"],
    )


async def price_candles(symbol: str) -> dict[str, Any]:
    url = URL.format(symbol=symbol)
    body = db.get_cached_page(url, CACHE_MINUTES)
    if body is None:
        try:
            async with httpx.AsyncClient(timeout=20, headers={"User-Agent": settings.user_agent}) as client:
                resp = await client.get(url)
            resp.raise_for_status()
            if parse_chart(resp.text):
                body = resp.text
                db.put_cached_page(url, body)
        except (httpx.HTTPError, ValueError, KeyError) as exc:
            log.warning("price history for %s: %s", symbol, exc)
        body = body or db.get_cached_page(url, ANY_AGE)

    candles = parse_chart(body) if body else []
    if candles:
        return {"source": "Yahoo Finance", "candles": candles, "dividends": parse_dividends(body)}
    recorded = [
        {"time": p["day"], **dict.fromkeys(("open", "high", "low", "close"), p["close"]), "volume": p["volume"] or 0}
        for p in db.price_history(symbol)
    ]
    return {"source": "recorded", "candles": recorded, "dividends": []}

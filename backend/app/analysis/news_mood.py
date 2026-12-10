"""Does the news since the last close point to a positive or negative start next session?

A reading of headlines, not a forecast: we keep score of every call so readers can see how
often it was right. Information only: nothing here feeds into fair values or buying prices.
"""

from __future__ import annotations

from datetime import date, datetime, time, timedelta
from typing import Any

from .common import PKT

CLOSED_AFTER, OPENS = time(17, 0), time(9, 0)  # same as track_record: PSX's day is surely over
MIN_HEADLINES = 3
MIXED_BELOW = 0.25  # |net| under this: the news points both ways
FLAT_BELOW = 0.1  # an opening move under 0.1% either way is too small to call
SECTOR_FLOOR, COMPANY_FLOOR = 0.02, 0.005  # so a story about a small sector still counts a little
TOP = 3


def _weekday_before(day: date) -> date:
    day -= timedelta(days=1)
    while day.weekday() >= 5:
        day -= timedelta(days=1)
    return day


def _weekday_from(day: date) -> date:
    while day.weekday() >= 5:
        day += timedelta(days=1)
    return day


def next_session(now: datetime) -> dict[str, Any]:
    """The trading day the news points at, and since when news counts.

    trading: the market is open now, so the call for today was made before the open.
    """
    now = now.astimezone(PKT)
    today, t = now.date(), now.time()
    weekday = today.weekday() < 5
    if weekday and t >= CLOSED_AFTER:
        last_close, target = today, _weekday_from(today + timedelta(days=1))
    elif weekday:
        last_close, target = _weekday_before(today), today
    else:
        last_close, target = _weekday_before(today), _weekday_from(today)
    return {
        "since": datetime.combine(last_close, CLOSED_AFTER, PKT),
        "last_close": last_close,
        "target_day": target,
        "trading": weekday and OPENS <= t < CLOSED_AFTER,
    }


def index_weights(rows: list[dict[str, Any]]) -> tuple[dict[str, float], dict[str, float]]:
    """Each company's and each sector group's share of the KSE-100 (0-1).

    rows: index constituents as {"symbol", "weight_pct", "sector"} with sector already grouped.
    """
    companies: dict[str, float] = {}
    sectors: dict[str, float] = {}
    for r in rows:
        w = (r.get("weight_pct") or 0) / 100
        companies[r["symbol"]] = w
        if r.get("sector"):
            sectors[r["sector"]] = sectors.get(r["sector"], 0) + w
    return companies, sectors


def weight(item: dict[str, Any], companies: dict[str, float], sectors: dict[str, float]) -> float:
    """How much of the market a headline touches."""
    if item["scope"] == "market":
        return 1.0
    if item["scope"] == "sector":
        return max(SECTOR_FLOOR, sum(sectors.get(s["name"], 0) for s in item["sectors"] if s["effect"] == item["effect"]))
    return max(COMPANY_FLOOR, sum(companies.get(c["symbol"], 0) for c in item["companies"]))


def counts(item: dict[str, Any]) -> bool:
    """News with a clear direction about what comes next; not recaps of the session just ended."""
    return item.get("kind") == "news" and item["effect"] in ("positive", "negative") and item["topic"] != "index" and item["scope"] != "none"


def outlook(items: list[dict[str, Any]], since: datetime, companies: dict[str, float], sectors: dict[str, float]) -> dict[str, Any]:
    """items: classified, merged news (market_news.latest()); one entry per story."""
    used = []
    for item in items:
        if counts(item) and datetime.fromisoformat(item["published"]) >= since:
            used.append({**item, "weight": round(weight(item, companies, sectors), 4)})
    pos = sum(i["weight"] for i in used if i["effect"] == "positive")
    neg = sum(i["weight"] for i in used if i["effect"] == "negative")
    net = (pos - neg) / (pos + neg) if used else 0.0
    if len(used) < MIN_HEADLINES:
        lean = "quiet"
    elif abs(net) < MIXED_BELOW:
        lean = "mixed"
    else:
        lean = "positive" if net > 0 else "negative"

    def top(effect: str) -> list[dict[str, Any]]:
        chosen = sorted((i for i in used if i["effect"] == effect), key=lambda i: (i["weight"], i["published"]), reverse=True)[:TOP]
        return [{k: i[k] for k in ("title", "url", "source", "why", "published", "scope")} | {"sectors": [s["name"] for s in i["sectors"]][:3]} for i in chosen]

    return {
        "lean": lean,
        "score": round(net, 3),
        "positive": round(pos, 4),
        "negative": round(neg, 4),
        "counted": len(used),
        "counted_positive": sum(i["effect"] == "positive" for i in used),
        "counted_negative": sum(i["effect"] == "negative" for i in used),
        "top_good": top("positive"),
        "top_bad": top("negative"),
    }


def index_change(rows: list[dict[str, Any]]) -> float | None:
    """The KSE-100's change since the last close (%), from its constituents' moves and weights."""
    total = sum(r.get("weight_pct") or 0 for r in rows if r.get("change_pct") is not None)
    if total < 50:  # most of the index is missing: don't guess
        return None
    return round(sum((r.get("weight_pct") or 0) * r["change_pct"] for r in rows if r.get("change_pct") is not None) / total, 2)


def judge(lean: str, moved_pct: float | None) -> str | None:
    """right, wrong or flat; None when there is nothing to judge."""
    if lean not in ("positive", "negative") or moved_pct is None:
        return None
    if abs(moved_pct) < FLAT_BELOW:
        return "flat"
    return "right" if (moved_pct > 0) == (lean == "positive") else "wrong"

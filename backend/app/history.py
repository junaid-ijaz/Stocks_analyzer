"""What a product's price history says: the lowest price we've seen, and whether its discount is real.

A shop's "was" price is its own claim. We check it against what we actually saw the product sell for in
the month before it was marked down. If the shop says "was Rs 5,000, now Rs 3,500" but it sold at
Rs 4,000 for most of that month, the real discount is 12%, not 30%.
"""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any

from .sales import MAX_OFF, MIN_OFF

WINDOW = timedelta(days=30)  # how far back before a markdown we look for its usual price
ENOUGH = timedelta(days=7)   # at full price at least this long in that window, or we can't tell
TOLERANCE = 0.05             # a "was" within 5% of the usual price counts as honest: rounding, small rises
LOWEST_AFTER = timedelta(days=14)  # "lowest price we've seen" only means something after a fortnight


def _t(iso: str) -> datetime:
    return datetime.fromisoformat(iso)


def off(price: float, was: float | None) -> float:
    return 1 - price / was if was and was > price else 0.0


def reduced(row: dict[str, Any]) -> bool:
    return MIN_OFF <= off(row["price"], row["was"]) <= MAX_OFF


def check(rows: list[dict[str, Any]]) -> dict[str, Any] | None:
    """Is the current discount real? `rows` are the price changes, oldest first: {at, price, was}.

    None when the product isn't reduced. Otherwise a status:
      inflated: the "was" price is well above what it really sold for before the markdown;
      honest:   the "was" price matches what it sold for;
      unknown:  we didn't see it at full price long enough before the markdown to tell.
    """
    if not rows or not reduced(rows[-1]):
        return None
    now = rows[-1]
    start = len(rows) - 1  # the markdown began at the first row of the reduced run at the end
    while start > 0 and reduced(rows[start - 1]):
        start -= 1
    began = _t(rows[start]["at"])
    result: dict[str, Any] = {"status": "unknown", "since": rows[start]["at"], "regular": None, "real_off": None}

    # How long each full price held in the month before the markdown.
    held: dict[float, timedelta] = {}
    for row, nxt in zip(rows[:start], rows[1 : start + 1]):
        if reduced(row):
            continue
        lo, hi = max(_t(row["at"]), began - WINDOW), min(_t(nxt["at"]), began)
        if hi > lo:
            held[row["price"]] = held.get(row["price"], timedelta()) + (hi - lo)
    if sum(held.values(), timedelta()) < ENOUGH:
        return result

    # The price it sold at for most of that month: a rise just before the sale doesn't become "usual".
    regular = max(held, key=lambda p: (held[p], p))
    real = off(now["price"], regular)
    result.update(regular=regular, real_off=round(real, 4),
                  status="inflated" if now["was"] > regular * (1 + TOLERANCE) else "honest")
    return result


def stats(rows: list[dict[str, Any]], first_seen: str, now: str) -> dict[str, Any]:
    """Lowest and highest price we've seen, since when, and whether today's price is the lowest."""
    prices = [r["price"] for r in rows]
    low, high = min(prices), max(prices)
    low_at = next(r["at"] for r in rows if r["price"] == low)
    tracked = _t(now) - _t(first_seen)
    return {
        "low": low,
        "low_at": low_at,
        "high": high,
        "since": first_seen,
        "changes": len(rows) - 1,
        # Only once we've watched it a while, and only if it has ever cost more.
        "lowest_now": tracked >= LOWEST_AFTER and rows[-1]["price"] == low and high > low,
    }

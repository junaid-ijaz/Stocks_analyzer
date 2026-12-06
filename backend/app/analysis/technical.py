"""Price trends from daily candles: timing hints, not buy or sell signals."""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any

from .common import pct_change

PERIODS = [("1M", 1), ("3M", 3), ("6M", 6), ("1Y", 12), ("3Y", 36), ("5Y", 60)]


def sma(closes: list[float], n: int) -> float | None:
    return sum(closes[-n:]) / n if len(closes) >= n else None


def rsi(closes: list[float], n: int = 14) -> float | None:
    """Wilder's RSI."""
    if len(closes) < n * 3:
        return None
    moves = [b - a for a, b in zip(closes, closes[1:])]
    up = sum(max(m, 0) for m in moves[:n]) / n
    down = sum(max(-m, 0) for m in moves[:n]) / n
    for m in moves[n:]:
        up = (up * (n - 1) + max(m, 0)) / n
        down = (down * (n - 1) + max(-m, 0)) / n
    if up == down == 0:
        return 50.0
    return 100.0 if down == 0 else 100 - 100 / (1 + up / down)


def turning_points(candles: list[dict[str, Any]], width: int = 5) -> tuple[list[float], list[float]]:
    """Lows and highs that stand out from `width` days on each side."""
    lows, highs = [], []
    for i in range(width, len(candles) - width):
        window = candles[i - width: i + width + 1]
        if candles[i]["low"] == min(c["low"] for c in window):
            lows.append(candles[i]["low"])
        if candles[i]["high"] == max(c["high"] for c in window):
            highs.append(candles[i]["high"])
    return lows, highs


def levels(values: list[float], price: float, below: bool) -> list[float]:
    """The two nearest levels on one side of the price, at least 2% apart."""
    side = sorted((v for v in set(values) if (v < price) == below and v != price), reverse=below)
    out: list[float] = []
    for v in side:
        if not out or abs(v / out[-1] - 1) >= 0.02:
            out.append(v)
    return out[:2]


def trusted(candles: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Candles since the last impossible jump.

    PSX limits daily moves to about 10%, so a 35% jump between two days a week
    apart or less is a split or bonus the source didn't adjust for.
    """
    start = 0
    for i in range(1, len(candles)):
        a, b = candles[i - 1], candles[i]
        near = (date.fromisoformat(b["time"]) - date.fromisoformat(a["time"])).days <= 7
        if near and not 0.65 < b["close"] / a["close"] < 1.35:
            start = i
    return candles[start:]


def _months_back(d: date, months: int) -> date:
    y, m = divmod(d.year * 12 + d.month - 1 - months, 12)
    return date(y, m + 1, min(d.day, 28))


def performance(candles: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Price change per period, and total return (with dividends) where known."""
    out = []
    for label, months in PERIODS:
        row: dict[str, Any] = {"period": label, "price_pct": None, "total_pct": None}
        out.append(row)
        if not candles:
            continue
        last = candles[-1]
        target = _months_back(date.fromisoformat(last["time"]), months)
        start = next((c for c in reversed(candles) if c["time"] <= target.isoformat()), None)
        if start is None:
            # "5 years" of history usually starts a few days late: allow a week.
            first = candles[0]
            if date.fromisoformat(first["time"]) - target <= timedelta(days=7):
                start = first
        # Too long a trading gap would describe some other period.
        if start is None or (target - date.fromisoformat(start["time"])).days > 14:
            continue
        row["price_pct"] = pct_change(last["close"], start["close"])
        if last.get("adj") and start.get("adj"):
            row["total_pct"] = pct_change(last["adj"], start["adj"])
    return out


def technical(hist: dict[str, Any], today: date | None = None) -> dict[str, Any]:
    today = today or date.today()
    candles = trusted(hist["candles"]) if hist["source"] != "recorded" else []
    out: dict[str, Any] = {"available": False, "performance": performance(candles), "notes": [], "trend": None}
    if len(candles) < 60 or (today - date.fromisoformat(candles[-1]["time"])).days > 14:
        out["reason"] = "Not enough recent daily prices to read a trend."
        return out
    closes = [c["close"] for c in candles]
    price = closes[-1]
    s50, s200, r = sma(closes, 50), sma(closes, 200), rsi(closes)
    lows, highs = turning_points(candles[-130:])
    v20, v90 = (sum(c["volume"] for c in candles[-n:]) / n for n in (20, min(90, len(candles))))
    vol = (v20 / v90 - 1) * 100 if v90 else None

    def side(avg: float | None) -> str | None:
        if avg is None:
            return None
        gap = price / avg - 1
        return "Up" if gap > 0.01 else "Down" if gap < -0.01 else "Flat"

    short, long = side(s50), side(s200)
    notes = out["notes"]
    words = {"Up": "above", "Down": "below", "Flat": "close to"}
    if long:
        mood = {"Up": "a positive", "Down": "a negative", "Flat": "no clear"}[long]
        notes.append(f"Price is {words[long]} its 200-day average, which suggests {mood} long-term trend.")
    if short:
        mood = {"Up": "buyers have had the upper hand", "Down": "sellers have had the upper hand", "Flat": "it has moved sideways"}[short]
        notes.append(f"Price is {words[short]} its 50-day average: lately {mood}.")
    if r is not None:
        if r >= 70:
            notes.append(f"RSI is {r:.0f} (high): it has risen fast, so buying now carries short-term timing risk.")
        elif r <= 30:
            notes.append(f"RSI is {r:.0f} (low): it has fallen fast. It may bounce, or keep falling.")
        else:
            notes.append(f"RSI is {r:.0f}: neither overheated nor oversold.")
    if vol is not None and abs(vol) >= 25:
        notes.append(f"Trading has been {'busier' if vol > 0 else 'quieter'} than usual over the last month.")
    return {
        **out, "available": True, "as_of": candles[-1]["time"], "price": price, "sma50": s50, "sma200": s200, "rsi": r,
        "support": levels(lows, price, True), "resistance": levels(highs, price, False),
        "volume_change_pct": vol, "short_trend": short, "long_trend": long,
        "trend": {"Up": "Positive", "Down": "Negative", "Flat": "Neutral"}.get(long or short or "", None),
    }

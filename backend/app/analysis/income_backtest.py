"""What if you had bought a dividend plan some months ago? Dividends received and what the shares are worth now.

Uses each company's real past prices and dividends, both adjusted for later bonus shares and splits,
so share counts and payments stay comparable. The companies are today's picks, so this shows how
they paid, not how picks made back then would have done. Information, not advice.
"""

from __future__ import annotations

from datetime import date
from typing import Any

PERIODS = (6, 12, 24, 36)  # months back the user can test
MAX_GAP_DAYS = 10  # no price within this many days of the start: the company wasn't trading then


def months_back(today: date, months: int) -> date:
    y, m = divmod(today.month - 1 - months, 12)
    year, month = today.year + y, m + 1
    for day in (today.day, 30, 29, 28):
        try:
            return date(year, month, day)
        except ValueError:
            continue
    raise ValueError(today)


def month_keys(start: date, end: date) -> list[str]:
    out, y, m = [], start.year, start.month
    while (y, m) <= (end.year, end.month):
        out.append(f"{y}-{m:02d}")
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return out


def one_company(symbol: str, invest: float, candles: list[dict[str, Any]], dividends: list[dict[str, Any]], start: date, tax_rate: float) -> dict[str, Any]:
    """Buy with `invest` at the first close on or after `start`, collect dividends, value at the last close."""
    s = start.isoformat()
    bought = next((c for c in candles if c["time"] >= s), None)
    if not candles or candles[0]["time"] > s or bought is None or (date.fromisoformat(bought["time"]) - start).days > MAX_GAP_DAYS:
        since = candles[0]["time"] if candles else None
        return {"symbol": symbol, "missing": True, "why": f"we only have its prices from {since}" if since else "we don't have its past prices"}
    price, last = bought["close"], candles[-1]
    shares = int(invest // price)
    if shares < 1:
        return {"symbol": symbol, "missing": True, "why": "one share cost more than the amount for this company"}
    # Bought at the close of `bought` day: dividends whose ex-date is later are ours.
    paid = [{"date": d["date"], "per_share": d["amount"], "amount": d["amount"] * shares * (1 - tax_rate)} for d in dividends if d["date"] > bought["time"] and d["date"] <= last["time"]]
    cost = shares * price
    return {
        "symbol": symbol, "missing": False,
        "bought_on": bought["time"], "bought_at": price, "shares": shares, "cost": cost,
        "now_on": last["time"], "now_at": last["close"], "value": shares * last["close"],
        "price_change_pct": (last["close"] / price - 1) * 100,
        "dividends": sum(p["amount"] for p in paid), "payments": paid,
    }


def simulate(picks: list[dict[str, Any]], data: dict[str, dict[str, Any]], months: int, tax_rate: float, goal_per_year: float, today: date) -> dict[str, Any]:
    """picks: [{"symbol", "invest"}]; data: symbol -> {"candles", "dividends"}; goal: income wanted a year, after tax."""
    start = months_back(today, months)
    companies = [one_company(p["symbol"], p["invest"], (data.get(p["symbol"]) or {}).get("candles") or [], (data.get(p["symbol"]) or {}).get("dividends") or [], start, tax_rate) for p in picks]
    held = [c for c in companies if not c["missing"]]
    invested = sum(c["cost"] for c in held)
    value = sum(c["value"] for c in held)
    received = sum(c["dividends"] for c in held)
    end = max((date.fromisoformat(c["now_on"]) for c in held), default=today)
    keys = month_keys(start, end)
    by_month = dict.fromkeys(keys, 0.0)
    for c in held:
        for p in c["payments"]:
            if p["date"][:7] in by_month:
                by_month[p["date"][:7]] += p["amount"]
    goal = goal_per_year * months / 12
    return {
        "months": months, "start": start.isoformat(), "end": end.isoformat(), "tax_rate": tax_rate,
        "invested": invested, "value_now": value, "dividends": received,
        "price_change_pct": (value / invested - 1) * 100 if invested else None,
        "total_return_pct": ((value + received) / invested - 1) * 100 if invested else None,
        "goal": goal, "goal_met_pct": received / goal * 100 if goal and held else None,
        "per_month": [{"month": k, "amount": round(v, 2)} for k, v in by_month.items()],
        "companies": companies, "tested": len(held), "missing": len(companies) - len(held),
    }

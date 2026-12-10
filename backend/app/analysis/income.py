"""How much to invest, and in which companies, for a chosen dividend income.

Built from what each company paid over the last 12 months. That is no promise: companies
cut dividends. Information to help people decide, never advice.
"""

from __future__ import annotations

import re
from collections import Counter
from datetime import date, timedelta
from typing import Any

from .market_news import sector_group
from .valuation import steady_dividends

PERIODS = {"month": 12, "quarter": 4, "year": 1}
# Dividend tax withheld at source: most companies, for people on the FBR's active taxpayer list and off it.
TAX = {"filer": 0.15, "nonfiler": 0.30, "none": 0.0}

MIN_YIELD, MAX_YIELD = 3.0, 20.0  # above this, the price has often fallen for a reason
MAX_PAYOUT = 100  # paying out more than it earns can't last
MIN_HEALTH = 55
MIN_MARKET_CAP = 5e9
MIN_TRADED = 1e6  # rupees a day, so shares can be bought and sold
PER_SECTOR = 2
YIELD_CAP = 12.0  # in the ranking, extra yield beyond this earns nothing


def payments_last_year(dividends: list[dict[str, Any]], today: date) -> list[dict[str, Any]]:
    start = (today - timedelta(days=365)).isoformat()
    return [d for d in dividends if d["date"] > start]


def describe(row: dict[str, Any], dividends: list[dict[str, Any]], traded: float | None, today: date) -> tuple[dict[str, Any] | None, str | None]:
    """The company as a choice, and why it fails our checks (None if it passes).

    No choice at all when it paid nothing in the last 12 months: there is no income to plan with.
    """
    price, pe, yld = row.get("price"), row.get("pe"), row.get("dividend_yield_pct")
    paid = payments_last_year(dividends, today)
    if not price or not yld or not paid:
        return None, "no dividend in the last 12 months"
    payout = yld * pe if pe and pe > 0 else None
    health = row.get("quality_score")
    choice = {
        "symbol": row["symbol"], "name": row.get("name") or row["symbol"], "sector": sector_group(row.get("sector")) or "Other companies",
        "price": price, "yield_pct": yld, "payout_pct": payout, "health": health, "label": row.get("valuation_label"),
        "shariah": row.get("shariah"),
        "score": min(yld, YIELD_CAP) / YIELD_CAP * 50 + (health or 0) * 0.3 + (10 if payout is not None and payout <= 75 else 0) + (10 if row.get("valuation_label") == "Undervalued" else 0),
        "months": sorted({int(d["date"][5:7]) for d in paid}),
        "payments": [{"month": int(d["date"][5:7]), "per_share": d["amount"]} for d in paid],
    }
    return choice, problem(row, dividends, traded, yld, payout, today)


def problem(row: dict[str, Any], dividends: list[dict[str, Any]], traded: float | None, yld: float, payout: float | None, today: date) -> str | None:
    if re.search(r"SUSPENDED|WINDING|NON-COMPLIANT|DEFAULTER", row.get("name") or ""):
        return "flagged by PSX"
    if not steady_dividends(dividends, today):
        return "dividends not paid every year, or cut sharply"
    if not MIN_YIELD <= yld <= MAX_YIELD:
        return "dividend too small" if yld < MIN_YIELD else "dividend unusually high, which often doesn't last"
    if payout is None or payout > MAX_PAYOUT:
        return "pays out more than it earns"
    if (row.get("quality_score") or 0) < MIN_HEALTH:
        return "weaker financial health"
    if (row.get("market_cap") or 0) < MIN_MARKET_CAP or (traded is not None and traded < MIN_TRADED):
        return "too small or rarely traded"
    if row.get("valuation_label") == "Overvalued" and row.get("valuation_confidence") != "Low":
        return "looks overvalued"
    return None


def candidate(row: dict[str, Any], dividends: list[dict[str, Any]], traded: float | None, today: date) -> tuple[dict[str, Any] | None, str | None]:
    """The company as one of our suggestions, or why it isn't one."""
    if not dividends:
        return None, "no dividend in the last 12 months"
    choice, why = describe(row, dividends, traded, today)
    return (None, why) if why else (choice, None)


def choose(candidates: list[dict[str, Any]], count: int, spread_months: bool) -> list[dict[str, Any]]:
    """Best first, at most PER_SECTOR from a sector. For monthly or quarterly income, months not yet
    covered by an earlier pick count in a company's favour."""
    left, picked, covered = sorted(candidates, key=lambda c: -c["score"]), [], set()
    sectors: Counter[str] = Counter()
    while left and len(picked) < count:
        def gain(c: dict[str, Any]) -> float:
            return c["score"] + (4 * min(3, len(set(c["months"]) - covered)) if spread_months else 0)
        able = [c for c in left if sectors[c["sector"]] < PER_SECTOR]
        if not able:
            break
        best = max(able, key=gain)
        picked.append(best)
        left.remove(best)
        sectors[best["sector"]] += 1
        covered |= set(best["months"])
    return picked


MAX_CHOSEN = 20


def plan(amount: float, period: str, tax: str, count: int, shariah_only: bool, rows: list[dict[str, Any]],
         dividends: dict[str, list[dict[str, Any]]], traded: dict[str, float], today: date, chosen: list[str] | None = None) -> dict[str, Any]:
    """chosen: the companies the user picked, instead of ours."""
    per_year = PERIODS[period]
    keep = 1 - TAX[tax]
    left_out: Counter[str] = Counter()
    pool, options = [], []
    for row in rows:
        if shariah_only and not row.get("shariah"):
            continue
        divs = dividends.get(row["symbol"]) or []
        if not divs:
            continue
        c, why = describe(row, divs, traded.get(row["symbol"]), today)
        if why:
            left_out[why] += 1
        if c:
            options.append(c | {"passed": why is None, "reason": why})
            if why is None:
                pool.append(c)
    if chosen:
        by = {o["symbol"]: o for o in options}
        picks = [by[s] for s in dict.fromkeys(chosen) if s in by][:MAX_CHOSEN]
    else:
        picks = choose(pool, count, period != "year")
    picked = {p["symbol"] for p in picks}
    options.sort(key=lambda o: (not o["passed"], -o["score"]))
    out: dict[str, Any] = {
        "amount": amount, "period": period, "tax": tax, "tax_rate": TAX[tax], "count": count, "shariah_only": shariah_only,
        "chosen_by": "you" if chosen else "us", "picks": [], "total": None, "months": [],
        "considered": len(pool) + sum(left_out.values()), "qualified": len(pool),
        "left_out": [{"reason": r, "count": n} for r, n in left_out.most_common()],
        "options": [{k: v for k, v in o.items() if k not in ("score", "payments")} | {"picked": o["symbol"] in picked} for o in options],
    }
    if not picks:
        return out

    # Equal money in each: simple, and no single dividend cut matters too much.
    yearly_gross_needed = amount * per_year / keep
    average_yield = sum(p["yield_pct"] for p in picks) / len(picks) / 100
    each = yearly_gross_needed / average_yield / len(picks)
    months = [0.0] * 12
    for p in picks:
        shares = max(1, round(each / p["price"]))
        invest = shares * p["price"]
        yearly = sum(x["per_share"] for x in p["payments"]) * shares
        for x in p["payments"]:
            months[x["month"] - 1] += x["per_share"] * shares * keep
        out["picks"].append({k: v for k, v in p.items() if k not in ("score", "payments", "passed", "reason")} | {"passed": p.get("passed", True), "reason": p.get("reason"),
            "shares": shares, "invest": invest, "yearly_dividend": yearly, "yearly_after_tax": yearly * keep,
        })
    invest = sum(p["invest"] for p in out["picks"])
    yearly = sum(p["yearly_dividend"] for p in out["picks"])
    for p in out["picks"]:
        p["weight"] = p["invest"] / invest * 100
    out["total"] = {
        "invest": invest, "yearly": yearly, "yearly_after_tax": yearly * keep, "tax": yearly * TAX[tax],
        "per_period_after_tax": yearly * keep / per_year, "yield_pct": yearly / invest * 100,
    }
    out["months"] = [{"month": m + 1, "amount": v} for m, v in enumerate(months)]
    return out

"""A check-up of the shares someone owns: how they're spread, priced and how sound they are.

Information, not advice: it points at things to look into and never says buy or sell.
"""

from __future__ import annotations

import re
from typing import Any

from .market_news import BAD, GOOD, MOVES, sector_group

# Share of the money (%) at which each check becomes "watch" and "problem".
ONE_COMPANY = (25, 40)
ONE_SECTOR = (35, 50)
OVERVALUED = (20, 40)
WEAK = (10, 25)
FEW_COMPANIES = 5
OTHER = "Other companies"

# (rule from market_news, whether it goes up, what to call it)
SCENARIOS = [
    ("rates", False, "Interest rates fall"),
    ("rates", True, "Interest rates rise"),
    ("rupee", False, "The rupee gets weaker"),
    ("oil", True, "Oil gets more expensive"),
    ("power", True, "Electricity gets more expensive"),
    ("gas", True, "Gas gets more expensive"),
]
_MOVES = {m[0]: m for m in MOVES}


def _level(share: float, limits: tuple[int, int]) -> str:
    return "problem" if share > limits[1] else "watch" if share > limits[0] else "good"


def _list(names: list[str], most: int = 4) -> str:
    shown = names[:most]
    if len(names) > most:
        return ", ".join(shown) + f" and {len(names) - most} more"
    return " and ".join([", ".join(shown[:-1]), shown[-1]] if len(shown) > 1 else shown)


def holding_rows(holdings: list[dict[str, Any]], market: dict[str, dict[str, Any]]) -> list[dict[str, Any]]:
    out = []
    for h in holdings:
        m = market.get(h["symbol"]) or {}
        price, shares, cost = m.get("price"), h["shares"], h["cost"]
        value = price * shares if price else None
        gain = value - cost * shares if value is not None and cost else None
        out.append({
            "symbol": h["symbol"], "name": m.get("name") or h["symbol"], "shares": shares, "cost": cost, "price": price, "value": value,
            "change_pct": m.get("change_pct"), "today": m["change"] * shares if m.get("change") is not None and value is not None else None,
            "gain": gain, "gain_pct": (price / cost - 1) * 100 if gain is not None else None, "weight": None,
            "sector": sector_group(m.get("sector")) or OTHER, "label": m.get("valuation_label"), "confidence": m.get("valuation_confidence"),
            "fair_value": m.get("fair_value"), "upside_pct": m.get("upside_pct"), "health": m.get("quality_score"),
            "yield_pct": m.get("dividend_yield_pct"), "yield_is_minimum": bool(m.get("dividend_yield_is_minimum")),
        })
    total = sum(r["value"] for r in out if r["value"])
    for r in out:
        if r["value"] and total:
            r["weight"] = r["value"] / total * 100
    return sorted(out, key=lambda r: -(r["value"] or 0))


def checks(rows: list[dict[str, Any]], sectors: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """rows and sectors: biggest first, only those with a value."""
    out: list[dict[str, Any]] = []

    def add(level: str, title: str, text: str) -> None:
        out.append({"level": level, "title": title, "text": text})

    def money(picked: list[dict[str, Any]]) -> float:
        return sum(r["weight"] for r in picked)

    big = rows[0]
    level = _level(big["weight"], ONE_COMPANY)
    if len(rows) == 1:
        add("problem", "All in one company", f"All your money is in {big['symbol']}. If it has a bad year, so do you.")
    elif level == "good":
        add("good", "No company is too big", f"Your biggest holding, {big['symbol']}, is {big['weight']:.0f}% of your money.")
    else:
        add(level, "A lot in one company", f"{big['symbol']} is {big['weight']:.0f}% of your money, so bad news there would hurt. Under {ONE_COMPANY[0]}% is safer.")

    if len(rows) > 1:
        # "Other companies" is a mix, so it isn't one risk.
        top = next((s for s in sectors if s["name"] != OTHER), None)
        level = _level(top["weight"], ONE_SECTOR) if top else "good"
        if level == "good":
            add("good", "Spread across sectors", f"No single sector is more than {ONE_SECTOR[0]}% of your money.")
        else:
            add(level, "A lot in one sector", f"{top['weight']:.0f}% of your money is in {top['name']}. Companies in one sector often fall together.")
        if len(rows) < FEW_COMPANIES:
            add("watch", "Only a few companies", f"You own {len(rows)}. With {FEW_COMPANIES} or more, one bad company does less damage.")

    sure = [r for r in rows if r["label"] in ("Undervalued", "Fairly valued", "Overvalued") and r["confidence"] != "Low"]
    if money(sure) < 50:
        add("unknown", "Price: not enough to go on", f"We can estimate a fair value with reasonable confidence for only {money(sure):.0f}% of your money.")
    else:
        dear = [r for r in sure if r["label"] == "Overvalued"]
        level = _level(money(dear), OVERVALUED)
        names = _list([r["symbol"] for r in dear])
        if not dear:
            add("good", "Nothing looks overvalued", "None of the companies we can estimate costs much more than we think it is worth.")
        elif level == "good":
            add("good", "Little looks overvalued", f"Only {money(dear):.0f}% of your money is in companies that look overvalued: {names}.")
        else:
            add(level, "Some companies look overvalued", f"{money(dear):.0f}% of your money is in {names}, which cost more than we think they are worth.")

    scored = [r for r in rows if r["health"] is not None]
    if money(scored) < 50:
        add("unknown", "Health: not enough to go on", f"We have a financial health score for only {money(scored):.0f}% of your money.")
    else:
        weak = [r for r in scored if r["health"] < 45]
        level = _level(money(weak), WEAK)
        if not weak:
            add("good", "No weak companies", "Every company we can score is in reasonable financial health.")
        else:
            add(level, "Weak companies" if level != "good" else "Very little in weak companies", f"{money(weak):.0f}% of your money is in {_list([r['symbol'] for r in weak])}, which score under 45 out of 100 for financial health.")

    flagged = [r for r in rows if re.search(r"SUSPENDED|WINDING|NON-COMPLIANT|DEFAULTER", r["name"])]
    if flagged:
        add("problem", "PSX has flagged a company", f"{_list([r['symbol'] for r in flagged])}: PSX marks it as suspended, winding up or breaking its rules. You may find it hard to sell.")
    losing = [r for r in rows if r["label"] == "Loss-making" and r not in flagged]
    if losing:
        add("watch", "Making a loss", f"{_list([r['symbol'] for r in losing])} lost money over the last year.")
    order = {"problem": 0, "watch": 1, "unknown": 2, "good": 3}
    return sorted(out, key=lambda c: order[c["level"]])


def scenarios(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """How much of the money is in sectors that each event usually helps or hurts."""
    out = []
    for key, up, title in SCENARIOS:
        _, _, _, _, effects, why_up, why_down = _MOVES[key]
        good, bad = (GOOD, BAD) if up else (BAD, GOOD)
        helped = [r for r in rows if effects.get(r["sector"]) == good]
        hurt = [r for r in rows if effects.get(r["sector"]) == bad]
        if helped or hurt:
            out.append({
                "title": title, "why": why_up if up else why_down,
                "helped_pct": sum(r["weight"] for r in helped), "hurt_pct": sum(r["weight"] for r in hurt),
                "helped": [r["symbol"] for r in helped], "hurt": [r["symbol"] for r in hurt],
            })
    return out


def related_news(rows: list[dict[str, Any]], items: list[dict[str, Any]], most: int = 5) -> list[dict[str, Any]]:
    """Recent news naming their companies, or good or bad for their sectors."""
    symbols = {r["symbol"] for r in rows}
    groups = {r["sector"] for r in rows} - {OTHER}
    own, sector = [], []
    for n in items:
        if any(c["symbol"] in symbols for c in n["companies"]):
            own.append(n)
        elif n["effect"] != "neutral" and any(s["name"] in groups and not s.get("company_only") for s in n["sectors"]):
            sector.append(n)
    return (own + sector)[:most]


def checkup(holdings: list[dict[str, Any]], market: dict[str, dict[str, Any]], news: list[dict[str, Any]]) -> dict[str, Any]:
    rows = holding_rows(holdings, market)
    valued = [r for r in rows if r["value"]]
    out: dict[str, Any] = {"holdings": rows, "sectors": [], "checks": [], "scenarios": [], "news": related_news(rows, news), "total": None}
    if not valued:
        return out
    weights: dict[str, float] = {}
    for r in valued:
        weights[r["sector"]] = weights.get(r["sector"], 0) + r["weight"]
    out["sectors"] = [{"name": n, "weight": w} for n, w in sorted(weights.items(), key=lambda s: -s[1])]
    bought = [r for r in valued if r["gain"] is not None]
    cost = sum(r["cost"] * r["shares"] for r in bought)
    gain = sum(r["gain"] for r in bought)
    moved = [r["today"] for r in valued if r["today"] is not None]
    total = sum(r["value"] for r in valued)
    out["total"] = {
        "value": total, "today": sum(moved) if moved else None,
        "gain": gain if bought else None, "gain_pct": gain / cost * 100 if bought else None, "gain_covers_all": len(bought) == len(rows),
        "dividends": sum(r["value"] * r["yield_pct"] / 100 for r in valued if r["yield_pct"]),
        "dividends_minimum": any(r["yield_is_minimum"] or r["yield_pct"] is None for r in valued),
    }
    out["checks"] = checks(valued, out["sectors"])
    out["scenarios"] = scenarios(valued)
    return out

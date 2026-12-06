"""Pulls the analysis together: earnings, target price, buying price, risks, verdict.

Everything here is a model estimate with its assumptions returned alongside.
"""

from __future__ import annotations

import statistics
from datetime import date, datetime, time
from typing import Any

from ..config import settings
from ..fundamentals import basis, usable_years
from ..parser import CompanyPage
from .common import PKT, clamp, company_kind, pct_change, price_date, price_is_old, quarter_key, quarter_series, year_series

MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"]


# ---- simple sums ------------------------------------------------------------

def buying_price(fair_value: float, margin: float) -> float:
    return fair_value * (1 - margin)


def total_return_pct(price: float, target: float, dividend: float = 0.0) -> float | None:
    return (target + dividend - price) / price * 100 if price > 0 else None


def pe_target(eps: float | None, multiple: float | None) -> float | None:
    """Expected EPS × fair P/E; meaningless for a loss, so None."""
    return eps * multiple if eps and multiple and eps > 0 and multiple > 0 else None


# ---- sections ---------------------------------------------------------------

def price_status(page: CompanyPage, now: datetime | None = None) -> dict[str, Any]:
    now = now or datetime.now(PKT)
    d = price_date(page.as_of)
    if d is None:
        kind, text = "unknown", "Date of this price is unknown"
    elif price_is_old(page.as_of, now.date()):
        kind, text = "old", "Old price: hasn't traded for over a month"
    elif d == now.date() and now.weekday() < 5 and time(9, 15) <= now.time() <= time(15, 45):
        kind, text = "delayed", "During trading, may be delayed"
    else:
        kind, text = "close", "Last closing price"
    return {"kind": kind, "text": text, "as_of": page.as_of, "previous_close": page.ldcp}


def pe_history(page: CompanyPage, candles: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """P/E at each fiscal year end: closing price then ÷ that year's EPS."""
    month = next((i + 1 for i, m in enumerate(MONTHS) if (page.fiscal_year_end or "").lower().startswith(m[:3])), None)
    if not month:
        return []
    out = []
    for year, eps in year_series(page.annual, "EPS"):
        end = date(year, month, 28)
        near = [c for c in candles if abs((date.fromisoformat(c["time"]) - end).days) <= 14]
        if near and eps > 0:
            c = min(near, key=lambda c: abs((date.fromisoformat(c["time"]) - end).days))
            out.append({"year": year, "pe": c["close"] / eps})
    return out


def earnings(page: CompanyPage, v: dict[str, Any], candles: list[dict[str, Any]]) -> dict[str, Any]:
    annual = year_series(page.annual, "EPS")
    quarters = quarter_series(page.quarterly, "EPS")
    latest = annual[-1] if annual else None
    prev = annual[-2] if len(annual) > 1 and annual[-2][0] == annual[-1][0] - 1 else None
    history = [h for h in pe_history(page, candles) if h["pe"] < 60]
    ttm = v["ttm_eps"]
    can_project = v["fair_value"] is not None
    return {
        "annual": [{"year": y, "eps": e} for y, e in annual],
        "quarters": [{"label": f"Q{q} {y}", "eps": e} for (y, q), e in quarters],
        "latest": {"year": latest[0], "eps": latest[1]} if latest else None,
        "previous": {"year": prev[0], "eps": prev[1]} if prev else None,
        "growth_pct": pct_change(latest[1], prev[1]) if latest and prev else None,
        "ttm": ttm,
        "projected": v["base_eps"] * (1 + v["growth_used"]) if can_project else None,
        "restated": sorted(p for p in page.eps_restated if quarter_key(p) is None),
        "pe_history": history,
        "pe_average": statistics.mean(h["pe"] for h in history) if len(history) >= 3 else None,
        "earnings_yield_pct": ttm / page.price * 100 if ttm and page.price else None,
        "pe_target": pe_target(v["base_eps"] * (1 + v["growth_used"]), v["pe_reference"]) if can_project else None,
    }


def targets(page: CompanyPage, v: dict[str, Any], dps: float | None) -> dict[str, Any] | None:
    """12-month scenarios around fair value.

    Base: fair value plus one year of expected earnings growth, assuming the
    price reaches it. Bear and bull: that, less or plus how much this company's
    yearly earnings normally swing (kept between 10% and 40%).
    """
    fv, price = v["fair_value"], page.price
    if fv is None or not price:
        return None
    eps = [e for _, e in year_series(page.annual, "EPS")]
    mean = statistics.mean(eps) if eps else 0
    swing = clamp(statistics.pstdev(eps) / mean, 0.10, 0.40) if len(eps) >= 3 and mean > 0 else 0.30
    base = fv * (1 + v["growth_used"])
    div = dps or 0.0
    return {
        "scenarios": [
            {"name": name, "price": p, "change_pct": pct_change(p, price), "total_return_pct": total_return_pct(price, p, div)}
            for name, p in (("Bearish", base * (1 - swing)), ("Base case", base), ("Bullish", base * (1 + swing)))
        ],
        "dividend": dps,
        "growth_used": v["growth_used"],
        "swing": swing,
        "explain": (
            f"Base case: fair value Rs {fv:.2f} plus one year of {v['growth_used']:.1%} expected growth, assuming the price gets there. "
            f"Bearish and bullish are {swing:.0%} lower and higher, "
            + ("based on how much this company's yearly earnings swing." if len(eps) >= 3 and mean > 0 else "a wide default, as its earnings history is short or poor.")
        ),
    }


def buying(page: CompanyPage, v: dict[str, Any]) -> dict[str, Any] | None:
    fv, price = v["fair_value"], page.price
    if fv is None or not price:
        return None
    rows = [
        {"name": n, "margin": m, "price": buying_price(fv, m)}
        for n, m in (("Conservative", settings.margin_conservative), ("Moderate", settings.margin_moderate), ("Aggressive", settings.margin_aggressive))
    ]
    low, high = rows[0]["price"], rows[-1]["price"]
    position = "Below preferred buying range" if price < low else "Above preferred buying range" if price > high else "Within buying range"
    return {"strategies": rows, "position": position}


SECTOR_RISKS = [
    (("OIL & GAS EXPLORATION",), "Commodity prices", "Income follows world oil and gas prices and the rupee-dollar rate."),
    (("OIL & GAS EXPLORATION", "POWER", "OIL & GAS MARKETING"), "Late payments", "Energy companies can be paid late because of Pakistan's circular debt."),
    (("REFINERY",), "Commodity prices", "Profit depends on the gap between crude oil and fuel prices, which swings widely."),
    (("COMMERCIAL BANKS",), "Interest rates and rules", "Profit moves with State Bank interest rates, and banks face special taxes and rules."),
    (("FERTILIZER",), "Gas prices and rules", "Gas is the main cost, and the government influences gas and urea prices."),
    (("CEMENT", "ENGINEERING"), "Economic cycle", "Sales follow construction, and coal, power or steel costs can squeeze profit."),
    (("TEXTILE", "APPAREL", "WEAVING"), "Cotton and currency", "Profit depends on cotton and energy costs, export orders and the rupee."),
    (("AUTOMOBILE",), "Currency and interest rates", "Imported parts cost more when the rupee falls, and car loans slow when rates rise."),
    (("PHARMACEUTICALS",), "Price rules", "The government controls the price of many medicines, and ingredients are imported."),
    (("SUGAR",), "Crop and government prices", "Profit depends on the cane crop and on government cane and sugar prices."),
    (("TECHNOLOGY",), "Currency", "Many tech firms earn in dollars, so a stronger rupee lowers income."),
    (("CHEMICAL", "SYNTHETIC", "VANASPATI"), "Commodity prices", "Profit depends on the price of raw materials, often imported in dollars."),
    (("TOBACCO",), "Tax", "Higher taxes on cigarettes can cut sales."),
    (("INSURANCE", "INV. BANKS", "MUTUAL FUND"), "Markets", "Profit includes gains on investments, so it falls when markets fall."),
]


def risks(page: CompanyPage, v: dict[str, Any], q: dict[str, Any], d: dict[str, Any], fund: dict[str, Any] | None, pe_average: float | None) -> dict[str, Any]:
    """Only risks backed by this company's figures, plus well-known ones for its sector."""
    items: list[dict[str, str]] = []

    def add(level: str, title: str, why: str) -> None:
        items.append({"level": level, "title": title, "why": why})

    eps = year_series(page.annual, "EPS")
    years = usable_years(page, fund)
    k = q["ratios"]
    if v["ttm_eps"] is not None and v["ttm_eps"] <= 0 or (eps and eps[-1][1] <= 0):
        add("High", "Making losses", "Its latest earnings are negative, so there is no profit to support the price.")
    elif v["label"] == "Loss-making":
        add("High", "No reliable profit", "Recent losses outweigh recent profits, so there is little to support the price.")
    elif len(eps) >= 2 and (c := pct_change(eps[-1][1], eps[-2][1])) is not None and c <= -10:
        add("High" if c <= -40 else "Medium", "Falling earnings", f"Profit per share fell {abs(c):.0f}% in FY{eps[-1][0]}.")
    if any(e <= 0 for _, e in eps[:-1]):
        add("Medium", "Past losses", "It made a loss in at least one of the recent years.")
    if years and (years[-1][1].get("equity") or 1) <= 0:
        add("High", "Negative equity", "It owes more than everything it owns.")
    if company_kind(page.sector) == "business":
        de = k["debt_to_equity"]
        if de is not None and de > 1:
            add("High" if de > 2 else "Medium", "Heavy debt", f"It owes lenders {de:.1f} times what belongs to shareholders.")
        debts = [(p, y["debt"]) for p, y in years if y.get("debt")]
        if len(debts) >= 2 and de is not None and de > 0.3 and (c := pct_change(debts[-1][1], debts[-2][1])) and c > 20:
            add("Medium", "Rising debt", f"Borrowing rose {c:.0f}% between {debts[-2][0][:4]} and {debts[-1][0][:4]}.")
        ic = k["interest_cover"]
        if ic is not None and ic < 2:
            add("High" if ic < 1 else "Medium", "Interest burden", "Operating profit barely covers the interest on its loans." if ic >= 1 else "Operating profit doesn't cover the interest on its loans.")
        if k["ocf"] is not None and k["ocf"] < 0:
            add("Medium", "Cash going out", "Its main business used up more cash than it brought in last year.")
    margins = year_series(page.ratios, "Net Profit Margin (%)")
    if len(margins) >= 2 and margins[-1][1] < margins[-2][1] * 0.8 and margins[-2][1] > 0:
        add("Medium", "Shrinking margins", f"It kept {margins[-1][1]:.1f}% of sales as profit, down from {margins[-2][1]:.1f}% a year before.")
    if v["upside_pct"] is not None and v["upside_pct"] <= -30:
        add("Medium", "Expensive price", "The price is well above what we estimate it is worth.")
    elif pe_average and v["pe"] and v["pe"] > 1.4 * pe_average:
        add("Medium", "Expensive against its past", f"P/E is {v['pe']:.1f}; its average at recent year ends is {pe_average:.1f}.")
    s = d.get("sustainability")
    if s and s["level"] == "Weak":
        add("Medium", "Dividend may be cut", s["why"])
    if page.volume is not None and page.price and page.volume * page.price < 500_000:
        add("Medium", "Hard to sell", "Very few shares trade each day, so you may not get the price you see.")
    if price_is_old(page.as_of):
        add("High", "Not trading", f"It last traded on {page.as_of}.")
    company = len(items)
    sector = (page.sector or "").upper()
    for names, title, why in SECTOR_RISKS:
        if any(n in sector for n in names):
            items.append({"level": "Sector", "title": title, "why": why})

    highs = sum(i["level"] == "High" for i in items)
    mediums = sum(i["level"] == "Medium" for i in items)
    if len(eps) < 2 and not company:
        overall = None  # no evidence either way
    else:
        overall = "High" if highs or mediums >= 3 else "Medium" if mediums else "Low"
    return {"overall": overall, "items": items, "company_count": company}


def completeness(page: CompanyPage, fund: dict[str, Any] | None, d: dict[str, Any], tech: dict[str, Any]) -> dict[str, Any]:
    years = [y for _, y in usable_years(page, fund)]
    checks = {
        "Recent price": page.price is not None and not price_is_old(page.as_of),
        "3+ years of earnings": len(year_series(page.annual, "EPS")) >= 3,
        "Quarterly earnings": bool(quarter_series(page.quarterly, "EPS")),
        "Balance sheet": any(y.get("equity") is not None for y in years),
        "Dividend record": d["status"] != "Unknown",
        "Price history": tech["available"],
    }
    if company_kind(page.sector) == "business":
        checks["Cash flow"] = any(y.get("ocf") is not None for y in years)
    have = sum(checks.values())
    return {"pct": round(have / len(checks) * 100), "have": have, "total": len(checks), "missing": [k for k, ok in checks.items() if not ok]}


def verdict(page: CompanyPage, v: dict[str, Any], q: dict[str, Any], risk: dict[str, Any], tech: dict[str, Any], data: dict[str, Any]) -> dict[str, Any]:
    """One label from price, financial health, risk and how sure the estimate is."""
    up, score, level = v["upside_pct"], q["score"], risk["overall"]
    confidence = v["confidence"] or "Low"
    if data["pct"] < 60:
        confidence = "Low"
    elif data["pct"] < 85 and confidence == "High":
        confidence = "Medium"

    if price_is_old(page.as_of) or not page.price:
        label = "Insufficient Data"
    elif v["label"] == "Loss-making":
        label = "Avoid / High Risk"
    elif up is None:
        label = "Insufficient Data"
    elif level == "High" and (up < 20 or score is None or score < 45):
        label = "Avoid / High Risk"
    elif up >= 20:
        good = score is not None and score >= 60 and level != "High" and confidence != "Low" and data["pct"] >= 85
        label = "Attractive" if good else "Potentially Undervalued"
    elif up <= -15:
        label = "Potentially Overvalued"
    else:
        label = "Fairly Valued"

    why: list[str] = []
    if up is not None and page.price:
        gap = (page.price / v["fair_value"] - 1) * 100
        why.append(f"The price is about {abs(gap):.0f}% {'above' if gap > 0 else 'below'} our estimated fair value." if abs(gap) >= 3 else "The price is close to our estimated fair value.")
    elif v.get("note"):
        why.append(v["note"])
    else:
        why.append("PSX doesn't publish enough earnings figures to estimate a fair value.")
    if score is not None:
        why.append(f"Its finances look {q['grade'].lower()} ({score}/100" + (", limited data" if q.get("limited") else "") + ").")
    real = [i for i in risk["items"] if i["level"] != "Sector"]
    real.sort(key=lambda i: i["level"] != "High")
    if real:
        why.append("Watch out for: " + ", ".join(i["title"].lower() for i in real[:3]) + ".")
    if tech["trend"] == "Negative":
        why.append("The price trend is down, so waiting may pay off." if label in ("Attractive", "Potentially Undervalued") else "The price trend is down.")
    elif tech["trend"] == "Positive" and label == "Attractive":
        why.append("The price trend is up.")
    reason = v["confidence_reason"] or "No fair value could be estimated."
    if data["pct"] < 85:
        missing = f"We couldn't get its {', '.join(m.lower() for m in data['missing'])}."
        reason = missing if confidence != v["confidence"] and v["confidence"] else f"{reason} {missing}"
    return {"label": label, "why": " ".join(why), "confidence": confidence, "confidence_reason": reason}


def outlook(page: CompanyPage, analysis: dict[str, Any], fund: dict[str, Any] | None, hist: dict[str, Any], tech: dict[str, Any], analysed_at: str) -> dict[str, Any]:
    from .technical import trusted

    v, q, d = analysis["valuation"], analysis["quality"], analysis["dividends"]
    earn = earnings(page, v, trusted(hist["candles"]) if hist["source"] != "recorded" else [])
    risk = risks(page, v, q, d, fund, earn["pe_average"])
    data = completeness(page, fund, d, tech)
    return {
        "verdict": verdict(page, v, q, risk, tech, data),
        "price_status": price_status(page),
        "targets": targets(page, v, d["dps_last_12m"]),
        "buying": buying(page, v),
        "earnings": earn,
        "risks": risk,
        "technical": tech,
        "completeness": data,
        "basis": basis(page, fund),
        "analysed_at": analysed_at,
    }

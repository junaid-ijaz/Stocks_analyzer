"""Financial health: a 0-100 score in four parts.

Figures we don't have are left out and the rest re-weighted, never counted as
zero. Benchmarks depend on the sector: banks and other financial companies
skip debt and cash-flow checks (borrowing is their business), margins are
judged against the sector, and capital-heavy sectors may carry more debt.
"""

from __future__ import annotations

import statistics
from typing import Any

from ..fundamentals import usable_years
from ..parser import CompanyPage
from .common import clamp, company_kind, median, growth_text, quarter_series, recent_growth, scale, series_cagr, year_series

WEIGHTS = {"profitability": 30, "growth": 25, "stability": 25, "cash_flow": 20}
LIMITED_CAP = 69
HEAVY = ("POWER", "CEMENT", "FERTILIZER", "REFINERY", "TRANSPORT")  # sectors that normally carry more debt


def _latest(table: dict, metric: str) -> float | None:
    s = year_series(table, metric)
    return s[-1][1] if s else None


def sector_margins(snapshots: dict[str, dict[str, Any]]) -> dict[str, float]:
    """Median net margin of sectors with at least 4 companies."""
    by: dict[str, list[float]] = {}
    for d in snapshots.values():
        m = _latest(d.get("ratios") or {}, "Net Profit Margin (%)")
        if m is not None and d.get("sector"):
            by.setdefault(d["sector"], []).append(m)
    return {s: median(v) for s, v in by.items() if len(v) >= 4}


def key_ratios(page: CompanyPage, fund: dict[str, Any] | None) -> dict[str, Any]:
    """Balance-sheet and cash-flow ratios from the latest group accounts; None where unknown."""
    years = usable_years(page, fund)
    kind = company_kind(page.sector)
    out: dict[str, Any] = dict.fromkeys(
        ("period", "roe_pct", "debt_to_equity", "interest_cover", "equity_to_assets_pct", "book_value", "pb", "cash_conversion", "ocf", "fcf"))
    out["applicable"] = kind == "business"
    if not years:
        return out
    period, y = years[-1]
    equity = y.get("equity")
    out["period"] = period
    if equity and equity > 0:
        if y.get("net_income") is not None:
            out["roe_pct"] = y["net_income"] / equity * 100
        if y.get("debt") is not None and kind == "business":
            out["debt_to_equity"] = y["debt"] / equity
        if page.shares:
            out["book_value"] = equity / page.shares
            out["pb"] = page.price / out["book_value"] if page.price else None
    if equity is not None and y.get("assets"):
        out["equity_to_assets_pct"] = equity / y["assets"] * 100
    if kind == "business":
        if y.get("ebit") is not None and y.get("interest"):
            out["interest_cover"] = y["ebit"] / abs(y["interest"])
        pairs = [(v["ocf"], v["net_income"]) for _, v in years[-3:] if v.get("ocf") is not None and v.get("net_income") is not None]
        if pairs and sum(n for _, n in pairs) > 0:
            out["cash_conversion"] = sum(o for o, _ in pairs) / sum(n for _, n in pairs)
        out["ocf"], out["fcf"] = y.get("ocf"), y.get("fcf")
    return out


def quality(page: CompanyPage, fund: dict[str, Any] | None = None, margins: dict[str, float] | None = None) -> dict[str, Any]:
    found: dict[str, list[tuple[float, str]]] = {k: [] for k in WEIGHTS}
    strengths: list[str] = []
    risks: list[str] = []
    kind = company_kind(page.sector)
    k = key_ratios(page, fund)

    # Profitability
    if (roe := k["roe_pct"]) is not None:
        found["profitability"].append((scale(roe, 0, 25), f"Return on equity {roe:.1f}%"))
        if roe >= 20:
            strengths.append(f"Earns {roe:.0f}% a year on shareholders' money")
    margin = _latest(page.ratios, "Net Profit Margin (%)")
    if margin is not None:
        typical = (margins or {}).get(page.sector or "")
        if typical is not None:
            found["profitability"].append((scale(margin, typical - 10, typical + 10), f"Keeps {margin:.1f}% of sales as profit (sector: {typical:.1f}%)"))
        else:
            found["profitability"].append((scale(margin, 0, 25), f"Keeps {margin:.1f}% of sales as profit"))
        if margin < 3:
            risks.append(f"Thin net profit margin ({margin:.1f}%)")
        elif typical is not None and margin > typical + 5:
            strengths.append("More profitable than most of its sector")

    # Growth
    eps = year_series(page.annual, "EPS")
    sales = year_series(page.annual, "Sales") or year_series(page.annual, "Total Income")
    for name, series in (("Sales", sales), ("Net profit", year_series(page.annual, "Profit after Taxation")), ("EPS", eps)):
        g = recent_growth(series)
        if g is not None:
            found["growth"].append((scale(g["rate"] * 100, -10, 20), f"{name} {growth_text(g)}"))
            if name != "EPS":
                continue
            latest = g["latest"] if g["latest"] is not None else g["rate"]
            if latest <= -0.05:
                risks.append(f"EPS fell {abs(latest):.0%} in the latest year")
            elif latest > 0 and g["rate"] >= 0.15:
                strengths.append("Profit per share is growing fast")
    if len(eps) >= 2 and series_cagr(eps) is None:
        if eps[0][1] <= 0 < eps[-1][1]:
            found["growth"].append((70, "Turned from loss to profit"))
        elif eps[-1][1] <= 0:
            found["growth"].append((0, "Latest year was a loss"))
    q = dict(quarter_series(page.quarterly, "EPS"))
    if q:
        yr, qn = max(q)
        prev, now = q.get((yr - 1, qn)), q[(yr, qn)]
        if prev is not None:
            if prev > 0:
                change = (now - prev) / prev * 100
                score, detail = scale(change, -30, 30), f"Q{qn} {yr} EPS {now:.2f} vs {prev:.2f} a year earlier ({change:+.0f}%)"
            else:
                score, detail = (80 if now > prev else 20), f"Q{qn} {yr} EPS {now:.2f} vs {prev:.2f} a year earlier"
            found["growth"].append((score, detail))
            if score >= 75:
                strengths.append("Latest quarter beat the same quarter last year")
            elif score <= 25:
                risks.append("Latest quarter's earnings fell from a year earlier")

    # Debt and stability
    if len(eps) >= 2:
        values = [v for _, v in eps]
        good = sum(1 for v in values if v > 0)
        mean = statistics.mean(values)
        cv = statistics.pstdev(values) / abs(mean) if mean else 2
        found["stability"].append((60 * good / len(values) + 0.4 * scale(-cv, -1, 0), f"Profitable in {good} of {len(values)} years"))
        if good < len(values):
            risks.append("Made a loss in at least one recent year")
        elif cv < 0.2:
            strengths.append("Very steady earnings")
    years = usable_years(page, fund)
    if years and (years[-1][1].get("equity") or 1) <= 0:
        found["stability"].append((0, "Owes more than it owns"))
        risks.append("Debts are larger than everything it owns (negative equity)")
    elif kind == "business":
        if (de := k["debt_to_equity"]) is not None:
            limit = 2.5 if any(h in (page.sector or "") for h in HEAVY) else 1.5
            found["stability"].append((scale(-de, -limit, 0), f"Debt is {de:.2f}× shareholders' money"))
            if de > limit * 0.8:
                risks.append(f"High debt ({de:.1f}× shareholders' money)")
            elif de < 0.2:
                strengths.append("Very little debt")
        if (ic := k["interest_cover"]) is not None:
            found["stability"].append((scale(ic, 1, 6), f"Operating profit covers interest {ic:.1f} times" if ic > 0 else "Operating profit doesn't cover interest"))
            if ic < 1.5:
                risks.append("Profit barely covers the interest on its debt")
    elif (ea := k["equity_to_assets_pct"]) is not None:
        lo, hi = (2, 9) if kind == "bank" else (5, 40)
        found["stability"].append((scale(ea, lo, hi), f"Own capital is {ea:.1f}% of assets"))

    # Cash flow quality
    if kind == "business":
        if (cc := k["cash_conversion"]) is not None:
            found["cash_flow"].append((scale(cc, 0, 1.2), f"Turned {clamp(cc, -9, 9):.0%} of recent profit into cash"))
        ocf = [v["ocf"] for _, v in years[-4:] if v.get("ocf") is not None]
        if ocf:
            n = sum(1 for v in ocf if v > 0)
            found["cash_flow"].append((n / len(ocf) * 100, f"Cash from operations positive in {n} of {len(ocf)} years"))
            if ocf[-1] < 0:
                risks.append("The business used up cash in its latest year")

    wanted = [p for p in WEIGHTS if not (p == "cash_flow" and kind != "business")]
    parts = {
        p: {"score": round(sum(s for s, _ in v) / len(v)), "detail": " · ".join(d for _, d in v), "weight": WEIGHTS[p]}
        for p, v in found.items() if v
    }
    base = {"parts": parts, "strengths": strengths, "risks": risks, "missing": [p for p in wanted if p not in parts],
            "not_applicable": [p for p in WEIGHTS if p not in wanted], "ratios": k}
    # Profit figures alone can't show a company is strong: keep it below "Strong" (70).
    if kind == "business":
        limited = k["debt_to_equity"] is None and k["interest_cover"] is None and "cash_flow" not in parts
    else:
        limited = k["equity_to_assets_pct"] is None
    base["limited"] = limited
    if len(parts) < 2:
        return {**base, "score": None, "grade": "Not enough data"}
    score = sum(v["score"] * v["weight"] for v in parts.values()) / sum(v["weight"] for v in parts.values())
    if limited:
        score = min(score, LIMITED_CAP)
    return {**base, "score": round(score), "grade": "Strong" if score >= 70 else "Average" if score >= 45 else "Weak"}

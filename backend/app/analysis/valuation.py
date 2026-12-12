"""Is the stock cheap or expensive right now?

Several models are run side by side and the middle one is the fair value.
Cash-flow, book-value and dividend models use group accounts from
fundamentals.py and are skipped, with the reason, where they don't suit. Each method is returned with its
inputs so the UI can show the working, not just a verdict.
"""

from __future__ import annotations

import statistics
from datetime import date, timedelta
from typing import Any

from ..config import settings
from ..fundamentals import basis, usable_years
from ..parser import CompanyPage
from .common import clamp, company_kind, median, price_is_old, quarter_series, growth_text, recent_growth, year_series


PAST_GROWTH_TRUST = 0.25
UNDERVALUED, OVERVALUED = 20, -15  # % gap to fair value
CHECK_ABOVE = 100  # a fair value over twice the price is more often a data problem than a bargain
MIN_HEALTH = 55  # backtest: cheap shares of weaker companies mostly stayed cheap
HIGH_YIELD = 5.0  # % dividend yield; with steady earnings and good health, the most reliable calls
ONE_OFF_YIELD = 15.0  # above this a special dividend is likely, so it doesn't count (a safety rule, not from the backtest)
BIG_GAP = 60  # gaps this large were right less consistently


def ttm_eps(page: CompanyPage) -> tuple[float | None, str]:
    """Trailing-12-month EPS and where it came from."""
    if page.price and page.pe_ttm and page.pe_ttm > 0:
        return page.price / page.pe_ttm, "price ÷ PSX P/E (TTM)"

    annual = year_series(page.annual, "EPS")
    quarters = quarter_series(page.quarterly, "EPS")
    if annual and quarters:
        fy, fy_eps = annual[-1]
        (latest_year, latest_q), _ = quarters[-1]
        if latest_year == fy + 1:
            q = dict(quarters)
            this_year = [q.get((latest_year, n)) for n in range(1, latest_q + 1)]
            last_year = [q.get((fy, n)) for n in range(1, latest_q + 1)]
            if None not in this_year and None not in last_year:
                return fy_eps - sum(last_year) + sum(this_year), "annual EPS adjusted with latest quarters"
    if annual:
        return annual[-1][1], f"FY{annual[-1][0]} EPS"
    return None, "no EPS data"


def growth_estimate(page: CompanyPage) -> tuple[float, str]:
    g = recent_growth(year_series(page.annual, "EPS"))
    source = "EPS"
    if g is None:
        g = recent_growth(year_series(page.annual, "Sales"))
        source = "sales"
    if g is None:
        return settings.terminal_growth, "no history, long-run rate used"
    # Past growth rarely continues: we carry a quarter of it forward and assume the long-run rate for
    # the rest. Backtested on PSX (scripts/backtest.py), trusting more of it made fair values less accurate.
    blended = PAST_GROWTH_TRUST * g["rate"] + (1 - PAST_GROWTH_TRUST) * settings.terminal_growth
    return clamp(blended, 0.0, settings.max_growth), f"{source} {growth_text(g)}; the latest year counts most, then mostly replaced by the long-run {settings.terminal_growth:.0%}"


def earnings_dcf(eps: float, growth: float, r: float = settings.cost_of_equity) -> float:
    gt = settings.terminal_growth
    value, e = 0.0, eps
    for year in range(1, 6):
        e *= 1 + growth
        value += e / (1 + r) ** year
    terminal = e * (1 + gt) / (r - gt)
    return value + terminal / (1 + r) ** 5


def justified_book(bvps: float, roe: float, r: float = settings.cost_of_equity) -> float:
    """Residual income with steady growth: book is worth more only if ROE beats the required return."""
    g = settings.terminal_growth
    return bvps * clamp((roe - g) / (r - g), 0.3, 3.0)


def dividend_discount(dps: float, growth: float, r: float = settings.cost_of_equity) -> float:
    """Two stages: `growth` for 5 years, then the long-run rate."""
    return earnings_dcf(dps, growth, r)


def yearly_dividends(dividends: list[dict[str, Any]]) -> dict[int, float]:
    out: dict[int, float] = {}
    for d in dividends:
        y = int(d["date"][:4])
        out[y] = out.get(y, 0) + d["amount"]
    return out


def ttm_dividends(dividends: list[dict[str, Any]], today: date | None = None) -> float:
    start = ((today or date.today()) - timedelta(days=365)).isoformat()
    return sum(d["amount"] for d in dividends if d["date"] > start)


def steady_dividends(dividends: list[dict[str, Any]], today: date | None = None) -> bool:
    """Paid in each of the last 4 full calendar years, never cut by more than 40%."""
    this_year = (today or date.today()).year
    by_year = yearly_dividends(dividends)
    v = [by_year.get(y, 0) for y in range(this_year - 4, this_year)]
    return all(v) and all(b >= 0.6 * a for a, b in zip(v, v[1:]))


def peer_pe(page: CompanyPage, snapshots: dict[str, dict[str, Any]]) -> tuple[float | None, str, int]:
    def usable(d: dict[str, Any]) -> float | None:
        pe = d.get("pe_ttm")
        return pe if pe and 0 < pe < 60 and not price_is_old(d.get("as_of")) else None

    sector = [usable(d) for s, d in snapshots.items() if d.get("sector") == page.sector and s != page.symbol]
    sector = [p for p in sector if p]
    if len(sector) >= 3:
        return median(sector), "sector median P/E", len(sector)
    market = [p for p in (usable(d) for d in snapshots.values()) if p]
    if len(market) >= 10:
        return median(market), "market median P/E (too few sector peers)", len(market)
    return None, "not enough peers loaded yet", 0


def valuation(page: CompanyPage, snapshots: dict[str, dict[str, Any]], fund: dict[str, Any] | None = None, r: float = settings.cost_of_equity) -> dict[str, Any]:
    """r: the yearly return the investor wants; each user can choose their own."""
    price = page.price
    eps, eps_source = ttm_eps(page)
    growth, growth_source = growth_estimate(page)
    methods: list[dict[str, Any]] = []
    skipped: list[dict[str, str]] = []  # models that don't suit this company, and why

    result: dict[str, Any] = {
        "price": price,
        "ttm_eps": eps,
        "ttm_eps_source": eps_source,
        "pe": price / eps if price and eps and eps > 0 else None,
        "growth_used": growth,
        "growth_source": growth_source,
        "assumptions": {
            "cost_of_equity": r,
            "terminal_growth": settings.terminal_growth,
        },
        "methods": methods,
        "skipped": skipped,
        "pe_reference": None,
        "pe_reference_source": None,
        "base_eps": None,
        "fair_value": None,
        "fair_low": None,
        "fair_high": None,
        "upside_pct": None,
        "label": "Not enough data",
        "range_position_pct": None,
        "confidence": None,
        "confidence_reason": None,
    }

    if page.week52_low is not None and page.week52_high and price and page.week52_high > page.week52_low:
        result["range_position_pct"] = (price - page.week52_low) / (page.week52_high - page.week52_low) * 100

    if price_is_old(page.as_of):
        result["note"] = f"The last price is from {page.as_of}, so it can't be compared with a fair value."
        return result
    if not price or eps is None:
        return result
    if eps <= 0:
        result["label"] = "Loss-making"
        result["note"] = "Earnings are negative, so earnings-based valuation does not apply."
        return result

    # Unstable earnings (a loss in recent years, or big swings) make the latest
    # 12 months a poor guide, so value on a blend with the multi-year average
    # and assume no growth beyond the long-run rate.
    annual_eps = [v for _, v in year_series(page.annual, "EPS")][-3:]
    normal = sum(annual_eps) / len(annual_eps) if annual_eps else None
    stable = len(annual_eps) >= 3 and min(annual_eps) > 0 and _variation(annual_eps) < 0.5
    base, base_note = eps, f"TTM EPS {eps:.2f}"
    if not stable and normal is not None:
        if normal <= 0:
            result["label"] = "Loss-making"
            result["note"] = "Average earnings over recent years are negative, so earnings-based valuation does not apply."
            return result
        base = (eps + normal) / 2
        base_note = f"EPS {base:.2f} (average of TTM {eps:.2f} and {len(annual_eps)}-year average {normal:.2f}, as earnings are unstable)"
        growth, growth_source = settings.terminal_growth, "earnings unstable, so only long-run growth assumed"
        result.update(growth_used=growth, growth_source=growth_source)
    result["earnings_stable"] = stable

    pe_ref, pe_source, peers = peer_pe(page, snapshots)
    result.update(base_eps=base, pe_reference=pe_ref, pe_reference_source=pe_source)
    if pe_ref:
        methods.append({
            "name": "Relative P/E",
            "value": base * pe_ref,
            "explain": f"{base_note} × {pe_source} {pe_ref:.1f} ({peers} companies)",
        })

    if normal is not None and normal > 0:
        methods.append({
            "name": "Earnings power (no growth)",
            "value": normal / r,
            "explain": f"Average EPS of last {len(annual_eps)} years {normal:.2f} ÷ required return {r:.0%}",
        })

    kind = company_kind(page.sector)
    years = [y for _, y in usable_years(page, fund)]

    # Book value, for banks and other financial companies.
    book = False
    if kind != "business":
        roes = [y["net_income"] / y["equity"] for y in years[-3:] if y.get("net_income") is not None and y.get("equity", 0) > 0]
        equity = years[-1].get("equity") if years else None
        if roes and equity and equity > 0 and page.shares:
            roe, bvps = sum(roes) / len(roes), equity / page.shares
            if roe > 0:
                book = True
                methods.append({
                    "name": "Book value and ROE",
                    "value": justified_book(bvps, roe, r),
                    "explain": f"Book value Rs {bvps:.2f} a share (group accounts) × the P/B its {roe:.0%} return on equity justifies at a {r:.0%} required return",
                })
        if not book:
            skipped.append({"name": "Book value and ROE", "reason": "No usable balance sheet available."})
        skipped.append({"name": "Cash flow (DCF)", "reason": "Not suitable: customers' deposits and investments swamp a financial company's cash flow."})

    # Earnings DCF suits ordinary businesses; financial ones fall back to it.
    if not book:
        methods.append({
            "name": "Earnings DCF (5 years)",
            "value": earnings_dcf(base, growth, r),
            "explain": f"{base_note} grown {growth:.1%}/yr for 5 years, then {settings.terminal_growth:.0%}, discounted at {r:.0%}",
        })

    if kind == "business":
        fcf = [y["fcf"] for y in years[-4:] if y.get("fcf") is not None]
        if len(fcf) < 3 or not page.shares:
            skipped.append({"name": "Cash flow (DCF)", "reason": "Fewer than 3 years of cash-flow statements available."})
        elif min(fcf) <= 0 or _variation(fcf) > 0.6:
            skipped.append({"name": "Cash flow (DCF)", "reason": "Free cash flow has been negative or swings too much to project."})
        else:
            per_share = sum(fcf) / len(fcf) / page.shares
            methods.append({
                "name": "Cash flow (DCF)",
                "value": earnings_dcf(per_share, growth, r),
                "explain": f"Average free cash flow of {len(fcf)} years, Rs {per_share:.2f} a share (group accounts), grown {growth:.1%}/yr for 5 years, then {settings.terminal_growth:.0%}, discounted at {r:.0%}",
            })

    dividends = (fund or {}).get("dividends") or []
    dps = ttm_dividends(dividends)
    payout = dps / eps
    if not steady_dividends(dividends):
        skipped.append({"name": "Dividends (DDM)", "reason": "Needs 4 years of steady dividends on record."})
    elif not 0.4 <= payout <= 1:
        skipped.append({"name": "Dividends (DDM)", "reason": f"Pays out {payout:.0%} of profit: " + ("too little for dividends to reflect its value." if payout < 0.4 else "more than it earns, which may not last.")})
    else:
        methods.append({
            "name": "Dividends (DDM)",
            "value": dividend_discount(dps, growth, r),
            "explain": f"Last 12 months' dividends Rs {dps:.2f} grown {growth:.1%}/yr for 5 years, then {settings.terminal_growth:.0%}, discounted at {r:.0%}",
        })

    values = [m["value"] for m in methods]
    fair = median(values)
    result.update(
        fair_value=fair,
        fair_low=min(values),
        fair_high=max(values),
        upside_pct=(fair - price) / price * 100,
    )
    up = result["upside_pct"]
    if up > CHECK_ABOVE:
        result["label"] = "Check the data"
        result["note"] = f"Our estimate is more than {CHECK_ABOVE // 100 + 1} times the price. That is more often a data problem (a one-off profit, a share split PSX hasn't applied) than a real bargain, so we don't call it undervalued."
    else:
        result["label"] = "Undervalued" if up >= UNDERVALUED else "Overvalued" if up <= OVERVALUED else "Fairly valued"
    result["dividend_yield_pct"] = dps / price * 100 if price else None
    result["_years"], result["_group_gap"] = len(annual_eps), basis(page, fund)["gap_pct"]
    return result


def with_health(v: dict[str, Any], health: float | None) -> dict[str, Any]:
    """Final label and confidence, once financial health is known. Rules chosen by backtest."""
    years, group_gap = v.pop("_years", None), v.pop("_group_gap", None)
    if v["fair_value"] is None:
        return v
    if v["label"] == "Undervalued" and (health is None or health < MIN_HEALTH):
        v["label"] = "Cheap but weak"
        v["note"] = f"The price is below our fair value, but its financial health is {'unknown' if health is None else f'{health:.0f}/100'}. In our tests, cheap shares of weaker companies mostly stayed cheap."
    up, stable, yld = v["upside_pct"], v.get("earnings_stable"), v.get("dividend_yield_pct") or 0
    one_off = yld > ONE_OFF_YIELD
    yld = 0 if one_off else yld
    if v["label"] == "Check the data":
        conf, why = "Low", "The fair value is far from the price, which usually means the data is off."
    elif years is not None and years < 3:
        conf, why = "Low", "PSX shows fewer than 3 years of earnings for this company."
    elif not stable:
        conf, why = "Low", "Earnings have been negative or swung widely in recent years."
    elif up >= BIG_GAP:
        conf, why = "Low", "The gap to fair value is very large; in our tests such calls were often wrong."
    elif v["label"] == "Overvalued" and health is not None and health >= MIN_HEALTH and yld >= HIGH_YIELD:
        conf, why = "Low", f"A healthy company paying a {yld:.0f}% dividend: in our tests, investors often kept paying more for these than our estimate."
    elif v["label"] == "Overvalued":
        conf, why = "Medium", "Steady earnings; our estimate is below the price."
    elif health is not None and health >= MIN_HEALTH and yld >= HIGH_YIELD:
        conf, why = "High", f"Steady earnings, good financial health and a {yld:.0f}% dividend yield: in our tests, these calls were the most reliable."
    else:
        conf = "Medium"
        why = "Steady earnings, but " + (
            "financial health is below 55." if health is None or health < MIN_HEALTH
            else "its very high dividend yield looks like a one-off payment." if one_off
            else f"a dividend yield under {HIGH_YIELD:.0f}%, so less backs up the estimate.")
    if conf == "High" and group_gap is not None and abs(group_gap) > 25:
        conf, why = "Medium", "Group profit differs a lot from the company-only profit PSX shows."
    v["confidence"], v["confidence_reason"] = conf, why
    return v


def _variation(values: list[float]) -> float:
    mean = sum(values) / len(values)
    if mean <= 0:
        return float("inf")
    return statistics.pstdev(values) / mean

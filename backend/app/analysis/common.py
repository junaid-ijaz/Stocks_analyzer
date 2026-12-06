from __future__ import annotations

import re
import statistics
from datetime import date, datetime, timedelta, timezone

from ..parser import CompanyPage


def year_series(table: dict[str, dict[str, float | None]], metric: str) -> list[tuple[int, float]]:
    """Annual values as [(year, value)] oldest first, skipping blanks."""
    row = table.get(metric) or {}
    out = []
    for period, value in row.items():
        if value is None or not period.strip().isdigit():
            continue
        out.append((int(period), value))
    return sorted(out)


def quarter_key(label: str) -> tuple[int, int] | None:
    m = re.match(r"Q([1-4])\s+(\d{4})", label.strip())
    return (int(m.group(2)), int(m.group(1))) if m else None


def quarter_series(table: dict[str, dict[str, float | None]], metric: str) -> list[tuple[tuple[int, int], float]]:
    row = table.get(metric) or {}
    out = []
    for period, value in row.items():
        key = quarter_key(period)
        if key and value is not None:
            out.append((key, value))
    return sorted(out)


def cagr(first: float, last: float, years: int) -> float | None:
    if years <= 0 or first <= 0 or last <= 0:
        return None
    return (last / first) ** (1 / years) - 1


def series_cagr(series: list[tuple[int, float]]) -> float | None:
    if len(series) < 2:
        return None
    (y0, v0), (y1, v1) = series[0], series[-1]
    return cagr(v0, v1, y1 - y0)


LATEST_WEIGHT = 0.6


def recent_growth(series: list[tuple[int, float]]) -> dict[str, float | None] | None:
    """Yearly growth with the latest year counting 60% and all earlier years 40%.

    Each side is limited to +/-50%, so a rebound from one bad year can't dominate.
    None when growth can't be measured (too short, or a loss at either end).
    """
    if series_cagr(series) is None:
        return None
    latest, before = series_cagr(series[-2:]), series_cagr(series[:-1])
    if latest is None:  # loss the year before
        return {"rate": clamp(series_cagr(series), -0.5, 0.5), "latest": None, "before": None}
    if before is None:
        return {"rate": clamp(latest, -0.5, 0.5), "latest": latest, "before": None}
    rate = LATEST_WEIGHT * clamp(latest, -0.5, 0.5) + (1 - LATEST_WEIGHT) * clamp(before, -0.5, 0.5)
    return {"rate": rate, "latest": latest, "before": before}


def growth_text(g: dict[str, float | None]) -> str:
    if g["latest"] is None:
        return f"{g['rate']:+.0%} a year"
    return f"{g['latest']:+.0%} last year" + (f", {g['before']:+.0%} a year before that" if g["before"] is not None else "")


def median(values: list[float]) -> float | None:
    return statistics.median(values) if values else None


def clamp(x: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, x))


def scale(x: float, lo: float, hi: float) -> float:
    """Map x linearly from [lo, hi] onto [0, 100], clamped."""
    if hi == lo:
        return 50.0
    return clamp((x - lo) / (hi - lo) * 100, 0, 100)


def restate_eps(page: CompanyPage) -> CompanyPage:
    """Put old EPS on today's share count, in place.

    PSX doesn't restate EPS after a split or bonus issue: a 5-for-1 split makes
    EPS look like it fell 80%. Profit / EPS gives each period's share count;
    where that is 30%+ below the latest one, EPS is scaled to match.
    """
    def counts(table: dict) -> dict[str, float]:
        profit, eps = table.get("Profit after Taxation") or {}, table.get("EPS") or {}
        out = {}
        for period, e in eps.items():
            p = profit.get(period)
            if e and p and abs(e) >= 0.2 and p / e > 0:
                out[period] = p / e
        return out

    annual, quarterly = counts(page.annual), counts(page.quarterly)
    quarters = [k for k in quarterly if quarter_key(k)]
    years = [k for k in annual if k.isdigit()]
    if quarters:
        base = quarterly[max(quarters, key=quarter_key)]
    elif years:
        base = annual[max(years)]
    else:
        return page
    for table, shares in ((page.annual, annual), (page.quarterly, quarterly)):
        for period, n in shares.items():
            if base / n >= 1.3:
                table["EPS"][period] = round(table["EPS"][period] * n / base, 2)
                page.eps_restated.append(period)
    return page


FINANCIAL = ("INSURANCE", "INV. BANKS", "MODARABAS", "LEASING", "MUTUAL FUND", "REAL ESTATE INVESTMENT")


def company_kind(sector: str | None) -> str:
    """'bank', 'financial' (insurers, funds, leasing...) or 'business'."""
    s = (sector or "").upper()
    if "COMMERCIAL BANKS" in s:
        return "bank"
    return "financial" if any(f in s for f in FINANCIAL) else "business"


PKT = timezone(timedelta(hours=5))


def price_date(as_of: str | None) -> date | None:
    m = re.search(r"([A-Z][a-z]{2} \d{1,2}, \d{4})", as_of or "")
    return datetime.strptime(m.group(1), "%b %d, %Y").date() if m else None


def price_is_old(as_of: str | None, today: date | None = None) -> bool:
    """No trade for over a month: suspended or barely traded, so the price means little."""
    d = price_date(as_of)
    return d is not None and ((today or datetime.now(PKT).date()) - d).days > 30


def pct_change(new: float | None, old: float | None) -> float | None:
    """None when the starting figure is zero or negative: the percentage would mislead."""
    return None if new is None or old is None or old <= 0 else (new - old) / old * 100

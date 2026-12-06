"""Balance sheet, cash flow and dividend history, which PSX pages don't carry.

Source: Yahoo Finance's unofficial endpoints (SYMBOL.KA). Yahoo reports GROUP
(consolidated) accounts; PSX pages often show company-only profit, so the two
are never mixed inside one ratio. See `basis` below.
"""

from __future__ import annotations

import json
import logging
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx

from . import db, history
from .config import settings
from .parser import CompanyPage

log = logging.getLogger(__name__)

URL = "https://query1.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/{symbol}.KA?period1={start}&period2={end}&type={types}"
FIELDS = {
    "TotalRevenue": "revenue", "NetIncomeCommonStockholders": "net_income", "OperatingCashFlow": "ocf",
    "FreeCashFlow": "fcf", "TotalDebt": "debt", "CommonStockEquity": "equity", "TotalAssets": "assets",
    "EBIT": "ebit", "InterestExpense": "interest",
}
MAX_AGE = timedelta(days=7)


def parse_statements(body: str) -> dict[str, dict[str, float]]:
    """-> {"2026-06": {"equity": ..., "ocf": ...}} in rupees. Absent figures stay absent."""
    out: dict[str, dict[str, float]] = {}
    for item in (json.loads(body).get("timeseries") or {}).get("result") or []:
        kind = item["meta"]["type"][0]
        name = FIELDS.get(kind.removeprefix("annual"))
        for v in item.get(kind) or []:
            raw = ((v or {}).get("reportedValue") or {}).get("raw")
            if name and raw is not None and v.get("currencyCode") == "PKR":
                out.setdefault(v["asOfDate"][:7], {})[name] = float(raw)
    return dict(sorted(out.items()))


async def load(symbol: str) -> dict[str, Any]:
    """Refresh what we store for a symbol; returns candles, dividends and splits too."""
    hist = await history.price_candles(symbol)
    old = db.get_fundamentals(symbol)
    statements = old["statements"] if old else {}
    fetched = old["fetched_at"] if old else None
    if not fetched or datetime.fromisoformat(fetched) < datetime.now(timezone.utc) - MAX_AGE:
        now = int(datetime.now(timezone.utc).timestamp())
        url = URL.format(symbol=symbol, start=now - 6 * 365 * 86400, end=now, types=",".join("annual" + f for f in FIELDS))
        try:
            async with httpx.AsyncClient(timeout=20, headers={"User-Agent": settings.user_agent}) as client:
                resp = await client.get(url)
            resp.raise_for_status()
            statements = parse_statements(resp.text) or statements
            fetched = db.now_iso()
        except (httpx.HTTPError, ValueError, KeyError) as exc:
            log.warning("statements for %s: %s", symbol, exc)
    has_history = hist["source"] == "Yahoo Finance"
    db.save_fundamentals(symbol, {
        "statements": statements,
        "fetched_at": fetched,
        "dividends": hist["dividends"] if has_history else (old or {}).get("dividends", []),
        "history_from": hist["candles"][0]["time"] if has_history else (old or {}).get("history_from"),
    })
    return hist


def usable_years(page: CompanyPage, fund: dict[str, Any] | None) -> list[tuple[str, dict[str, float]]]:
    """Statement years oldest first; nothing if they lag PSX's accounts by 2+ years."""
    rows = list(((fund or {}).get("statements") or {}).items())
    years = [int(y) for y in page.annual.get("EPS", {}) if y.isdigit()]
    if rows and years and max(years) - int(rows[-1][0][:4]) >= 2:
        return []
    return rows


def basis(page: CompanyPage, fund: dict[str, Any] | None) -> dict[str, Any]:
    """Are PSX's profit and Yahoo's the same accounts?"""
    psx_profit = page.annual.get("Profit after Taxation", {})
    for period, row in reversed(usable_years(page, fund)):
        p = psx_profit.get(period[:4])
        if p and row.get("net_income"):
            gap = (row["net_income"] - p * 1000) / abs(p * 1000)
            return {"same": abs(gap) <= 0.05, "gap_pct": gap * 100, "year": period}
    return {"same": None, "gap_pct": None, "year": None}

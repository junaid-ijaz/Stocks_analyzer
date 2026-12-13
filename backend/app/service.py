"""Glue between fetching, storage and analysis."""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime, time, timedelta, timezone
from time import monotonic
from typing import Any

from starlette.concurrency import run_in_threadpool

from . import db, fundamentals, insiders, psx
from .analysis.dividends import dividend_summary, read_letters
from .analysis.news import analyse_news, claude_available
from .analysis.common import PKT, pct_change, price_is_old, restate_eps, year_series
from .analysis.outlook import outlook
from .analysis.quality import quality, sector_margins
from .analysis.technical import technical
from .analysis.valuation import with_health, valuation
from .config import settings
from .parser import Announcement, CompanyPage, IndexRow

log = logging.getLogger(__name__)

STALE_AFTER = timedelta(hours=12)

refresh_state: dict[str, Any] = {"running": False, "phase": None, "done": 0, "total": 0, "errors": [], "finished_at": None}

# What users can choose to look at -> the PSX index that lists those stocks.
GROUPS = {"all": "ALLSHR", "kse100": "KSE100", "kse30": "KSE30"}

SHARIAH_INDEX = "KMIALLSHR"  # KMI All Share: PSX's index of Shariah-compliant stocks


SHARIAH_MAX_AGE_MINUTES = 6 * 60  # membership changes twice a year; its prices aren't used

# Prices: how often a visitor may make us fetch them again, and when PSX is surely shut.
PRICE_REFRESH_COOLDOWN_SECONDS = 60
PRICES_SETTLED_AFTER, PRICES_START = time(17, 0), time(9, 0)


async def shariah_symbols() -> set[str] | None:
    """Members of the KMI All Share index, or None if PSX can't be reached."""
    try:
        return {r.symbol for r in await psx.get_index(SHARIAH_INDEX, stale_ok=True, max_age_minutes=SHARIAH_MAX_AGE_MINUTES)}
    except psx.PSXError as exc:
        log.warning("could not load %s: %s", SHARIAH_INDEX, exc)
        return None


def page_from_dict(d: dict[str, Any]) -> CompanyPage:
    fields = {k: v for k, v in d.items() if not k.startswith("_")}
    fields["announcements"] = [Announcement(**a) for a in fields.get("announcements", [])]
    return restate_eps(CompanyPage(**fields))


async def load_company(symbol: str) -> CompanyPage:
    page = await psx.get_company(symbol)
    db.save_snapshot(page.symbol, page.sector, page.to_dict())
    db.record_price(page.symbol, page.price, page.volume)
    return restate_eps(page)  # after saving: stored pages keep PSX's own figures


def analyse(
    page: CompanyPage,
    snapshots: dict[str, dict[str, Any]] | None = None,
    funds: dict[str, dict[str, Any]] | None = None,
    margins: dict[str, float] | None = None,
    r: float = settings.cost_of_equity,
) -> dict[str, Any]:
    snapshots = snapshots if snapshots is not None else db.all_snapshots()
    funds = funds if funds is not None else db.all_fundamentals()
    margins = margins if margins is not None else sector_margins(snapshots)
    fund = funds.get(page.symbol)
    q = quality(page, fund, margins)
    v = with_health(valuation(page, snapshots, fund, r), q["score"])
    return {"valuation": v, "quality": q, "dividends": dividend_summary(page, v["ttm_eps"], fund=fund)}


async def full_analysis(page: CompanyPage, r: float) -> dict[str, Any]:
    """Everything the stock page shows."""
    hist = await fundamentals.load(page.symbol)
    snapshots, funds = db.all_snapshots(), db.all_fundamentals()
    a = analyse(page, snapshots, funds, r=r)
    tech = technical(hist, datetime.now(PKT).date())
    a["news"] = analyse_news(page, a["valuation"], a["quality"], use_claude=False)
    a["outlook"] = outlook(page, a, funds.get(page.symbol), hist, tech, db.now_iso(), a["news"])
    a["peers"] = sector_peers(page, snapshots, funds, r)
    return a


def summary_row(page: CompanyPage, snapshots: dict[str, dict[str, Any]], shariah: set[str] | None, funds: dict[str, dict[str, Any]], margins: dict[str, float], required: float) -> dict[str, Any]:
    a = analyse(page, snapshots, funds, margins, required)
    v, q, d = a["valuation"], a["quality"], a["dividends"]
    return {
        "symbol": page.symbol,
        "name": page.name,
        "sector": page.sector,
        "pe": v["pe"],
        "fair_value": v["fair_value"],
        "upside_pct": v["upside_pct"],
        "valuation_label": v["label"],
        "valuation_confidence": v.get("confidence"),
        "quality_score": q["score"],
        "quality_grade": q["grade"],
        "quality_limited": q["limited"],
        "range_position_pct": v["range_position_pct"],
        "change_1y_pct": page.change_1y_pct,
        "market_cap": page.market_cap,
        "shariah": (page.symbol in shariah) if shariah is not None else None,
        "dividend_status": d["status"],
        "dividend_yield_pct": d["yield_pct"],
        "dividend_yield_is_minimum": d["last_12m_is_minimum"],
    }


# Worked-out market tables, by (group, required return). Analysing every company takes
# a second or two, so it is done once per change in prices or company data, not per visitor.
_market_cache: dict[tuple[str, float], tuple[tuple[Any, ...], float, list[dict[str, Any]]]] = {}
MARKET_CACHE_SECONDS = 10 * 60  # a backstop: changes are normally noticed by the key


async def market_overview(group: str, required: float) -> dict[str, Any]:
    # Noted before reading, so prices that land in between can't be stored under the newer time.
    prices_time, data_version = psx.fetched_at(psx.index_path(GROUPS[group])), db.data_version
    # Stored prices straight away, even if a few minutes old; fresher ones are fetched meanwhile.
    rows = await psx.get_index(GROUPS[group], stale_ok=True)
    shariah = await shariah_symbols()
    made_from = (prices_time, shariah is None, data_version)
    cached = _market_cache.get((group, required))
    if cached and cached[0] == made_from and monotonic() - cached[1] < MARKET_CACHE_SECONDS:
        stocks = cached[2]
    else:
        # Hundreds of companies: keep the work off the event loop.
        stocks = await run_in_threadpool(_market_rows, rows, shariah, required)
        _market_cache[(group, required)] = (made_from, monotonic(), stocks)
    return {
        "group": group,
        "required_return": required,
        "stocks": stocks,
        "loaded": sum(1 for r in stocks if "valuation_label" in r),
        "refresh": refresh_state,
        "prices": prices_status(group),
    }


def prices_closed(now: datetime | None = None) -> bool:
    """True when PSX is surely not trading (weekend, or outside 9:00-17:00 in Pakistan), so prices
    won't move. Holidays aren't known, so on those it says open; that only means a refresh finds nothing new."""
    now = now or datetime.now(PKT)
    return now.weekday() >= 5 or not (PRICES_START <= now.time() < PRICES_SETTLED_AFTER)


def prices_status(group: str) -> dict[str, Any]:
    """How fresh a group's prices are, for the "prices as of" line and its refresh button."""
    path = psx.index_path(GROUPS[group])
    fetched = psx.fetched_at(path)
    wait = 0.0
    if fetched is not None:
        wait = max(0.0, PRICE_REFRESH_COOLDOWN_SECONDS - (datetime.now(timezone.utc) - fetched).total_seconds())
    return {
        "as_of": fetched.isoformat() if fetched else None,
        "updating": psx.updating(path),
        "market_closed": prices_closed(),
        "refresh_in_seconds": round(wait),
    }


async def refresh_prices(group: str) -> dict[str, Any]:
    """Fetch a group's prices now, when someone asks. At most once a minute, to be polite to PSX."""
    fetched = await psx.refresh(psx.index_path(GROUPS[group]), PRICE_REFRESH_COOLDOWN_SECONDS)
    return {"fetched": fetched, **prices_status(group)}


async def keep_prices_fresh() -> None:
    """While PSX trades, fetch each group's prices every few minutes, so visitors find them fresh."""
    while True:
        if not prices_closed():
            for index in GROUPS.values():
                try:
                    await psx.refresh(psx.index_path(index), settings.index_cache_minutes * 60 - 30)
                except psx.PSXError as exc:
                    log.warning("keeping %s fresh: %s", index, exc)
        await asyncio.sleep(settings.index_cache_minutes * 60)


async def rows_for(symbols: list[str], required: float) -> list[dict[str, Any]]:
    """Market rows for chosen companies, in the order given."""
    if not symbols:
        return []
    index = {r.symbol: r for r in await psx.get_index(GROUPS["all"], stale_ok=True)}
    found = await run_in_threadpool(_market_rows, [index[s] for s in symbols if s in index], await shariah_symbols(), required)
    rows = {r["symbol"]: r for r in found}
    return [rows.get(s) or {"symbol": s, "name": s} for s in symbols]


async def search_list() -> list[dict[str, Any]]:
    """Every company, with just what the search box shows. Much lighter than market_overview."""
    snapshots = db.all_snapshots()
    try:
        rows = {r.symbol: r for r in await psx.get_index(GROUPS["all"], stale_ok=True)}
    except psx.PSXError as exc:  # names still work without live prices
        log.warning("search list without live prices: %s", exc)
        rows = {}
    out = []
    for symbol in rows.keys() | snapshots.keys():
        r, s = rows.get(symbol), snapshots.get(symbol) or {}
        out.append({
            "symbol": symbol,
            "name": (r.name if r else None) or s.get("name") or symbol,
            "sector": s.get("sector"),
            "price": (r.price if r else None) or s.get("price"),
            "change_pct": r.change_pct if r else s.get("change_pct"),
            "market_cap": s.get("market_cap"),
        })
    return sorted(out, key=lambda c: -(c["market_cap"] or 0))


def _market_rows(rows: list[IndexRow], shariah: set[str] | None, required: float = settings.cost_of_equity) -> list[dict[str, Any]]:
    db.record_prices([(r.symbol, r.price, r.volume) for r in rows])
    snapshots, funds = db.all_snapshots(), db.all_fundamentals()
    margins = sector_margins(snapshots)
    out = []
    for r in rows:
        row: dict[str, Any] = r.__dict__.copy()
        # Index pages show free-float market cap; the full one is on the company page.
        row["free_float_cap"], row["market_cap"] = row["market_cap"], None
        row["shariah"] = (r.symbol in shariah) if shariah is not None else None
        if snap := snapshots.get(r.symbol):
            page = page_from_dict(snap)
            page.price = r.price or page.price  # index page is fresher than the stored company page
            row.update(summary_row(page, snapshots, shariah, funds, margins, required))
            row["price"] = page.price
        out.append(row)
    return out


def sector_peers(page: CompanyPage, snapshots: dict[str, dict[str, Any]], funds: dict[str, dict[str, Any]], r: float) -> list[dict[str, Any]]:
    """Companies in the same sector, for comparison."""
    margins = sector_margins(snapshots)
    out = []
    for symbol, snap in snapshots.items():
        if snap.get("sector") != page.sector or (symbol != page.symbol and price_is_old(snap.get("as_of"))):
            continue
        peer = page if symbol == page.symbol else page_from_dict(snap)
        a = analyse(peer, snapshots, funds, margins, r)
        v, q = a["valuation"], a["quality"]
        eps = year_series(peer.annual, "EPS")
        out.append({
            "symbol": symbol,
            "name": peer.name,
            "price": peer.price,
            "pe": v["pe"],
            "eps_growth_pct": pct_change(eps[-1][1], eps[-2][1]) if len(eps) >= 2 else None,
            "roe_pct": q["ratios"]["roe_pct"],
            "debt_to_equity": q["ratios"]["debt_to_equity"],
            "dividend_yield_pct": a["dividends"]["yield_pct"],
            "dividend_yield_is_minimum": a["dividends"]["last_12m_is_minimum"],
            "quality_score": q["score"],
            "quality_limited": q["limited"],
            "upside_pct": v["upside_pct"],
            "market_cap": peer.market_cap,
        })
    return sorted(out, key=lambda p: -(p["market_cap"] or 0))


def _fresh_symbols() -> set[str]:
    cutoff = datetime.now(timezone.utc) - STALE_AFTER
    return {sym for sym, s in db.all_snapshots().items() if datetime.fromisoformat(s["_updated_at"]) > cutoff}


async def refresh_all(only_stale: bool = False) -> None:
    """Load every listed company's page: about 15-20 minutes at the polite rate.

    KSE-100 companies go first. only_stale skips ones loaded recently, so a
    restart carries on where the last run stopped.
    """
    if refresh_state["running"]:
        return
    refresh_state.update(running=True, phase="companies", done=0, total=0, errors=[], finished_at=None)
    try:
        kse100 = {r.symbol for r in await psx.get_index("KSE100")}
        symbols = [r.symbol for r in await psx.get_index(GROUPS["all"])]
        if only_stale:
            fresh = _fresh_symbols()
            symbols = [s for s in symbols if s not in fresh]
        symbols.sort(key=lambda s: s not in kse100)
        refresh_state["total"] = len(symbols)
        for symbol in symbols:
            try:
                await load_company(symbol)
            except Exception as exc:
                refresh_state["errors"].append(f"{symbol}: {exc}")
                log.warning("refresh %s failed: %s", symbol, exc)
            refresh_state["done"] += 1
            await asyncio.sleep(0)

        # Accounts and dividend history; what we have is kept for a week.
        stored = db.all_fundamentals()
        cutoff = datetime.now(timezone.utc) - fundamentals.MAX_AGE
        due = []
        for s in sorted((r.symbol for r in await psx.get_index(GROUPS["all"])), key=lambda s: s not in kse100):
            at = (stored.get(s) or {}).get("fetched_at")
            if not at or datetime.fromisoformat(at) < cutoff:
                due.append(s)
        refresh_state.update(phase="financials", done=0, total=len(due))
        for symbol in due:
            try:
                await fundamentals.load(symbol)
            except Exception as exc:
                refresh_state["errors"].append(f"{symbol} financials: {exc}")
            refresh_state["done"] += 1
            await asyncio.sleep(1.5)

        # Then read new results letters for dividends. The PDFs are
        # large, so only KSE-100 letters are read ahead; other companies' are
        # read when someone opens their page.
        letters = [s for s in symbols if s in kse100]
        refresh_state.update(phase="dividends", done=0, total=len(letters))
        use_claude = claude_available()
        snapshots = db.all_snapshots()
        for symbol in letters:
            if symbol in snapshots:
                try:
                    await read_letters(page_from_dict(snapshots[symbol]), use_claude)
                except Exception as exc:
                    refresh_state["errors"].append(f"{symbol} dividends: {exc}")
            refresh_state["done"] += 1

        # PSX lists only the latest few insider forms, so save new ones before they drop off.
        pages = [p for p in map(page_from_dict, snapshots.values()) if any(map(insiders.is_insider_filing, p.announcements))]
        refresh_state.update(phase="insiders", done=0, total=len(pages))
        for page in pages:
            try:
                await insiders.read_filings(page)
            except Exception as exc:
                refresh_state["errors"].append(f"{page.symbol} insiders: {exc}")
            refresh_state["done"] += 1
    except Exception as exc:
        refresh_state["errors"].append(str(exc))
        log.exception("refresh failed")
    finally:
        refresh_state["running"] = False
        refresh_state["phase"] = None
        refresh_state["finished_at"] = db.now_iso()

from __future__ import annotations

import asyncio
import json
import logging
import re
from datetime import datetime
from contextlib import asynccontextmanager
from typing import Annotated, Literal

from fastapi import BackgroundTasks, Cookie, Depends, FastAPI, HTTPException, Query, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from starlette.concurrency import run_in_threadpool

from . import accounts, alerts, brokers, db, history, insiders, live, market_mood, market_news, metals, psx, service, track_record
from .analysis.dividends import read_letters, stored_letters
from .analysis.common import PKT
from .config import settings
from .licence import NeedsMarketData
from .analysis.income import PERIODS as INCOME_PERIODS, TAX as INCOME_TAX, plan as income_plan
from .analysis.income_backtest import PERIODS as TEST_PERIODS, simulate as income_test
from .analysis.portfolio import checkup
from .analysis.news import analyse_news, claude_available, news_summary

logging.basicConfig(level=logging.INFO)

DISCLAIMER = (
    "For information and education only, not investment advice. Data comes from the PSX Data "
    "Portal and may be delayed or incomplete. Valuations rest on the assumptions shown."
)
# Must stay above long-run growth, or the models divide by zero. Same limits in RequiredReturn.tsx.
MIN_RETURN, MAX_RETURN = 10, 30
SYMBOL = re.compile(r"^[A-Z0-9]{1,12}$")


@asynccontextmanager
async def lifespan(app: FastAPI):
    db.conn()
    jobs = [market_news.watch_news()]  # newspaper headlines: not PSX data
    if settings.market_data:
        jobs += [service.refresh_all(only_stale=True), alerts.watch_prices(), track_record.keep_record(), market_mood.keep_score(), service.keep_prices_fresh(), service.keep_markets_ready(), brokers.keep_fresh()]
    tasks = [asyncio.create_task(job) for job in jobs]
    yield
    for task in tasks:
        task.cancel()
    await psx.client().aclose()


app = FastAPI(title="Fairlight Value API", lifespan=lifespan)
app.include_router(accounts.router)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


def clean_symbol(symbol: str) -> str:
    s = symbol.upper().strip()
    if not SYMBOL.match(s):
        raise HTTPException(400, "Invalid symbol")
    return s


def required_return(required_return: Annotated[str | None, Cookie()] = None) -> float:
    """The user's own required yearly return (%), kept in a browser cookie."""
    try:
        pct = float(required_return or "")
    except ValueError:
        return settings.cost_of_equity
    return pct / 100 if MIN_RETURN <= pct <= MAX_RETURN else settings.cost_of_equity


RequiredReturn = Annotated[float, Depends(required_return)]


@app.get("/api/health")
async def health():
    return {"ok": True, "claude": claude_available()}


@app.get("/api/market", dependencies=[NeedsMarketData])
async def market(r: RequiredReturn, group: Literal["all", "kse100", "kse30"] = "all"):
    try:
        data = await service.market_overview(group, r)
    except psx.PSXError as exc:
        raise HTTPException(502, str(exc))
    return {**data, "disclaimer": DISCLAIMER}


@app.get("/api/market/prices", dependencies=[NeedsMarketData])
async def market_prices():
    """How fresh the prices are (the same for every group), and whether newer ones are on the way."""
    return service.prices_status()


@app.get("/api/market/stream", dependencies=[NeedsMarketData])
async def market_stream(group: Literal["all", "kse100", "kse30"] = "all"):
    """Server-sent events: the group's price status now, then again each time new prices are ready."""

    async def events():
        queue = live.subscribe()
        try:
            yield "retry: 5000\n\n"  # reconnect after 5s if the connection drops
            yield sse(service.prices_status())
            while True:
                try:
                    message = await asyncio.wait_for(queue.get(), KEEP_ALIVE_SECONDS)
                except TimeoutError:
                    yield ": still here\n\n"  # stops proxies closing a quiet connection
                    continue
                if message["group"] == group:
                    yield sse(message["prices"])
        finally:
            live.unsubscribe(queue)

    # Each event must reach the browser at once. no-transform: compression (in Next.js, or a proxy)
    # would otherwise hold events back to compress them together. X-Accel-Buffering: same, for proxies.
    headers = {"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"}
    return StreamingResponse(events(), media_type="text/event-stream", headers=headers)


KEEP_ALIVE_SECONDS = 20


def sse(data: dict) -> str:
    return f"event: prices\ndata: {json.dumps(data)}\n\n"


@app.post("/api/market/prices", dependencies=[NeedsMarketData])
async def refresh_market_prices():
    """Fetch the latest prices from PSX now, for every group (at most once a minute)."""
    try:
        return await service.refresh_prices()
    except psx.PSXError as exc:
        raise HTTPException(502, f"Couldn't reach PSX for the latest prices: {exc}")


@app.get("/api/watchlist", dependencies=[NeedsMarketData])
async def watchlist(user: accounts.User, r: RequiredReturn):
    """The signed-in user's companies with today's figures."""
    try:
        return await service.rows_for(accounts.watched(user["id"]), r)
    except psx.PSXError as exc:
        raise HTTPException(502, str(exc))


@app.get("/api/portfolio", dependencies=[NeedsMarketData])
async def portfolio(user: accounts.User, r: RequiredReturn, response: Response):
    """The signed-in user's shares and a check-up of them."""
    response.headers["Cache-Control"] = "no-store"
    holdings = accounts.owned(user["id"])
    try:
        rows = await service.rows_for([h["symbol"] for h in holdings], r)
    except psx.PSXError as exc:
        raise HTTPException(502, str(exc))
    items = (await run_in_threadpool(market_news.latest))["items"] if holdings else []
    return checkup(holdings, {row["symbol"]: row for row in rows}, items)


@app.get("/api/income-plan", dependencies=[NeedsMarketData])
async def income(
    r: RequiredReturn,
    amount: float = Query(20000, gt=0, le=100_000_000, allow_inf_nan=False),
    period: Literal["month", "quarter", "year"] = "month",
    tax: Literal["filer", "nonfiler", "none"] = "filer",
    count: int = Query(8, ge=3, le=12),
    shariah: bool = False,
    pick: str = Query("", max_length=300, description="Companies the user chose, comma-separated"),
):
    """Which dividend payers, and how much in each, for the income asked for. Information, not advice."""
    try:
        market = await service.market_overview("all", r)
    except psx.PSXError as exc:
        raise HTTPException(502, str(exc))
    rows = [s for s in market["stocks"] if s.get("valuation_label")]
    funds = db.all_fundamentals()
    dividends = {s["symbol"]: (funds.get(s["symbol"]) or {}).get("dividends") or [] for s in rows}
    today = datetime.now(PKT).date()
    chosen = [s for s in (x.strip().upper() for x in pick.split(",")) if SYMBOL.match(s)]
    return await run_in_threadpool(income_plan, amount, period, tax, count, shariah, rows, dividends, db.average_traded(), today, chosen)


@app.get("/api/income-backtest", dependencies=[NeedsMarketData])
async def income_backtest(
    pick: str = Query(..., max_length=600, description="SYMBOL:rupees pairs, comma-separated"),
    months: int = 12,
    amount: float = Query(20000, gt=0, le=100_000_000, allow_inf_nan=False),
    period: Literal["month", "quarter", "year"] = "month",
    tax: Literal["filer", "nonfiler", "none"] = "filer",
):
    """If you had bought this plan `months` ago: dividends received and what the shares are worth now. Information only."""
    if months not in TEST_PERIODS:
        raise HTTPException(400, f"months must be one of {TEST_PERIODS}")
    picks: list[dict] = []
    for part in pick.split(",")[:20]:
        symbol, _, rupees = part.strip().upper().partition(":")
        try:
            invest = float(rupees)
        except ValueError:
            continue
        if SYMBOL.match(symbol) and 0 < invest <= 100_000_000 and symbol not in {p["symbol"] for p in picks}:
            picks.append({"symbol": symbol, "invest": invest})
    if not picks:
        raise HTTPException(400, "No companies to test")
    gate = asyncio.Semaphore(4)  # be polite to the price source

    async def load(symbol: str) -> tuple[str, dict]:
        async with gate:
            h = await history.price_candles(symbol)
        dividends = h["dividends"] or (db.get_fundamentals(symbol) or {}).get("dividends") or []
        return symbol, {"candles": h["candles"], "dividends": dividends}

    data = dict(await asyncio.gather(*(load(p["symbol"]) for p in picks)))
    goal = amount * INCOME_PERIODS[period]
    return await run_in_threadpool(income_test, picks, data, months, INCOME_TAX[tax], goal, datetime.now(PKT).date())


@app.get("/api/news-mood", dependencies=[NeedsMarketData])
async def news_mood():
    """Does the news since the last close point to a positive or negative start? Information only."""
    return await market_mood.current()


@app.get("/api/news")
async def news():
    """Recent headlines and what they might mean for the market. Never used in valuations."""
    return await run_in_threadpool(market_news.latest)


@app.get("/api/search", dependencies=[NeedsMarketData])
async def search():
    return await service.search_list()


@app.get("/api/brokers", dependencies=[NeedsMarketData])
async def broker_list(response: Response):
    """Every PSX broker with its status, PSX's monthly rankings and who opens accounts online."""
    found = await brokers.brokers()
    if found is None:
        raise HTTPException(503, "The broker list is unavailable right now")
    response.headers["Cache-Control"] = "public, max-age=3600"
    return found


@app.get("/api/metals")
async def metal_prices(response: Response):
    """Gold and silver in rupees per tola, from world prices, for the zakat calculator."""
    found = await metals.prices()
    if found is None:
        raise HTTPException(503, "Gold and silver prices are unavailable right now")
    response.headers["Cache-Control"] = "public, max-age=600"
    return found


@app.get("/api/stocks/{symbol}/summary", dependencies=[NeedsMarketData])
async def stock_summary(symbol: str):
    """A company's headline figures, for page titles, search results and share images. Fast: read
    from the market table kept ready in memory, at the default required return, never from PSX."""
    row = await service.stock_summary(clean_symbol(symbol))
    if row is None:
        raise HTTPException(404, f"No listed company {symbol.upper()}")
    return row


@app.get("/api/stocks/{symbol}", dependencies=[NeedsMarketData])
async def stock(symbol: str, background: BackgroundTasks, r: RequiredReturn):
    symbol = clean_symbol(symbol)
    try:
        page = await service.load_company(symbol)
    except psx.PSXError as exc:
        raise HTTPException(404 if "Unknown" in str(exc) or "Not found" in str(exc) else 502, str(exc))
    analysis = await service.full_analysis(page, r)
    page_dict = page.to_dict()
    page_dict.pop("announcements")
    shariah = await service.shariah_symbols()
    # First visit: read this company's results letters in the background.
    if not stored_letters(symbol) and any(a.url for a in page.announcements):
        background.add_task(read_letters, page, claude_available())
        analysis["dividends"]["checking"] = True
    return {
        "company": page_dict,
        "required_return": r,
        **analysis,
        "shariah": {
            "compliant": (symbol in shariah) if shariah is not None else None,
            "source": "KMI All Share Index (PSX)",
        },
        "news_summary": news_summary(analysis["news"]),
        "price_history": db.price_history(symbol),
        "disclaimer": DISCLAIMER,
    }


@app.get("/api/stocks/{symbol}/news", dependencies=[NeedsMarketData])
async def stock_news(symbol: str, r: RequiredReturn, ai: bool = Query(True, description="Use Claude when available")):
    symbol = clean_symbol(symbol)
    try:
        page = await service.load_company(symbol)
    except psx.PSXError as exc:
        raise HTTPException(502, str(exc))
    analysis = service.analyse(page, r=r)
    use_claude = ai and claude_available()
    news = await run_in_threadpool(analyse_news, page, analysis["valuation"], analysis["quality"], use_claude)
    return {"news": news, "news_summary": news_summary(news), "claude": use_claude}


@app.get("/api/stocks/{symbol}/history", dependencies=[NeedsMarketData])
async def stock_history(symbol: str):
    return await history.price_candles(clean_symbol(symbol))


@app.get("/api/stocks/{symbol}/dividends", dependencies=[NeedsMarketData])
async def stock_dividends(symbol: str):
    """Reads any unread results letters now (can take ~10 s on first call)."""
    symbol = clean_symbol(symbol)
    try:
        page = await service.load_company(symbol)
    except psx.PSXError as exc:
        raise HTTPException(502, str(exc))
    await read_letters(page, claude_available())
    return service.analyse(page)["dividends"]


@app.get("/api/stocks/{symbol}/insiders", dependencies=[NeedsMarketData])
async def stock_insiders(symbol: str):
    """Insider trades, for information only. Reads any new forms first (a few seconds each)."""
    symbol = clean_symbol(symbol)
    try:
        await insiders.read_filings(await service.load_company(symbol))
    except psx.PSXError as exc:
        raise HTTPException(502, str(exc))
    return insiders.history(symbol)


@app.post("/api/refresh", dependencies=[NeedsMarketData])
async def refresh(background: BackgroundTasks):
    background.add_task(service.refresh_all)
    return {"started": not service.refresh_state["running"], "state": service.refresh_state}


@app.get("/api/refresh", dependencies=[NeedsMarketData])
async def refresh_status():
    return service.refresh_state

"""Reads every brand's shop every few hours, a few shops at a time, and saves what it finds."""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timedelta, timezone

import httpx

from . import alerts, db, price_alerts, products, shopify
from .brands import BRANDS, Brand
from .config import settings
from .sales import summarise

log = logging.getLogger(__name__)
LOOK_EVERY = timedelta(minutes=10)  # how often to see whether a brand is due


async def check(client: httpx.AsyncClient, brand: Brand) -> None:
    when = db.now_iso()
    try:
        items, complete = await shopify.products(client, brand)
        if not items:
            raise ValueError("the shop listed no products")
    except (httpx.HTTPError, ValueError, shopify.SlowedDown) as exc:
        log.warning("%s: %s: %s", brand.name, type(exc).__name__, exc)
        db.save_failure(brand.slug, f"{type(exc).__name__}: {exc}", when)
        return
    summary = {**summarise(brand, items), "complete": complete}
    on_sale = summary["status"] == "sale"
    # Part of a shop can show a sale has started (enough of what we read is reduced), but not that
    # it has ended: the reductions might be in the part we didn't get to.
    if complete or on_sale:
        db.record_sale(brand.slug, on_sale, summary["max_off"], when)  # before saving: it looks at the last check
    db.save_summary(brand.slug, summary, when)
    try:
        changes = products.save(brand.slug, items, when, complete)
    except Exception:  # the price history is extra: never let it stop the sale itself being saved
        log.exception("%s: couldn't save product prices", brand.name)
        changes = 0
    alerts.notify(brand.slug, summary)
    try:
        price_alerts.check(brand.slug)
    except Exception:  # never let one product's alert stop the rest of the read
        log.exception("%s: couldn't check price alerts", brand.name)
    log.info("%s: %d products%s, %d on sale, up to %d%% off, %d prices changed", brand.name, summary["items"], "" if complete else " (partial)", summary["on_sale_items"], summary["max_off"], changes)


def due(tried_at: str | None, now: datetime) -> bool:
    return tried_at is None or now - datetime.fromisoformat(tried_at) >= timedelta(hours=settings.check_every_hours)


def queue(tried: dict[str, str | None], now: datetime) -> list[Brand]:
    """The brands due a read: never-read ones first, then the longest since we tried."""
    due_now = [b for b in BRANDS if due(tried.get(b.slug), now)]
    return sorted(due_now, key=lambda b: tried.get(b.slug) or "")


async def keep_fresh() -> None:
    headers = {"User-Agent": settings.user_agent, "Accept": "application/json"}
    async with httpx.AsyncClient(timeout=30, headers=headers, follow_redirects=True) as client:
        while True:
            try:
                tried = {slug: s["tried_at"] for slug, s in db.statuses().items()}
                todo = queue(tried, datetime.now(timezone.utc))
                # Several shops at once, never two requests to the same shop at once: each shop's
                # own pace and "slow down" answers are kept exactly as they would be alone.
                gate = asyncio.Semaphore(settings.shops_at_once)

                async def one(brand: Brand) -> None:
                    async with gate:
                        await check(client, brand)
                        await asyncio.sleep(settings.request_delay_seconds)

                await asyncio.gather(*(one(b) for b in todo))
            except Exception:
                log.exception("sale check failed")
            await asyncio.sleep(LOOK_EVERY.total_seconds())

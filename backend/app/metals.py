"""Today's gold and silver prices in rupees per tola, for the zakat calculator.

World spot prices (US dollars a troy ounce) come from gold-api.com and the dollar rate from
open.er-api.com: both free and keyless. Pakistan's local (Sarafa) rates track these but can
differ a little, so the page says so and lets people type their own.
"""
from __future__ import annotations

import asyncio
import logging
import time
from datetime import datetime, timezone
from typing import Any

import httpx

from .config import settings

log = logging.getLogger(__name__)

TOLA_GRAMS = 11.664  # Same as frontend/src/lib/zakat.ts
OUNCE_GRAMS = 31.1034768
FRESH_SECONDS = 60 * 60
RETRY_SECONDS = 5 * 60  # after a failure, wait this long before asking the sources again

SPOT_URL = "https://api.gold-api.com/price/{}"
RATE_URL = "https://open.er-api.com/v6/latest/USD"

_last: dict[str, Any] | None = None
_next_try = 0.0  # monotonic time from which to ask the sources again
_lock = asyncio.Lock()


def per_tola(usd_per_ounce: float, pkr_per_usd: float) -> float:
    return usd_per_ounce / OUNCE_GRAMS * TOLA_GRAMS * pkr_per_usd


async def _fetch() -> dict[str, Any]:
    async with httpx.AsyncClient(timeout=10, headers={"User-Agent": settings.user_agent}) as client:
        gold, silver, rates = await asyncio.gather(
            client.get(SPOT_URL.format("XAU")), client.get(SPOT_URL.format("XAG")), client.get(RATE_URL)
        )
    for res in (gold, silver, rates):
        res.raise_for_status()
    gold_usd, silver_usd = float(gold.json()["price"]), float(silver.json()["price"])
    pkr = float(rates.json()["rates"]["PKR"])
    if not (gold_usd > 0 and silver_usd > 0 and 50 < pkr < 2000):
        raise ValueError(f"unlikely prices: gold {gold_usd}, silver {silver_usd}, PKR {pkr}")
    return {
        "gold_per_tola": round(per_tola(gold_usd, pkr)),
        "silver_per_tola": round(per_tola(silver_usd, pkr)),
        "gold_usd_per_ounce": gold_usd,
        "silver_usd_per_ounce": silver_usd,
        "pkr_per_usd": pkr,
        "updated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }


async def prices() -> dict[str, Any] | None:
    """The latest prices, at most an hour old while the sources are up; the last good ones when not."""
    global _last, _next_try
    async with _lock:
        if time.monotonic() < _next_try:
            return _last
        try:
            _last = await _fetch()
            _next_try = time.monotonic() + FRESH_SECONDS
        except (httpx.HTTPError, ValueError, KeyError, TypeError) as exc:
            log.warning("Gold and silver prices unavailable: %s", exc)
            _next_try = time.monotonic() + RETRY_SECONDS
        return _last

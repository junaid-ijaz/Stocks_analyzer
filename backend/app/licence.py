"""PSX's terms need a data licence to show its prices and data on a website. Until we have one,
PSX_MARKET_DATA stays off: nothing is fetched from PSX (or Yahoo, which resells PSX's prices) and
every endpoint that serves that data answers 503 "coming soon". Set PSX_MARKET_DATA=true once licensed."""

from __future__ import annotations

from fastapi import Depends, HTTPException

from .config import settings

COMING_SOON = "Share prices and company data are coming soon: we are arranging a data licence with PSX."


def market_data_on() -> None:
    if not settings.market_data:
        raise HTTPException(503, COMING_SOON)


NeedsMarketData = Depends(market_data_on)

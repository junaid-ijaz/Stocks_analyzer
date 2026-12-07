"""Fetch pages from the PSX Data Portal with caching and a polite rate limit."""

from __future__ import annotations

import asyncio
import re
import time

import httpx

from . import db
from .config import settings
from .parser import BASE_URL, CompanyPage, IndexRow, parse_company, parse_index

_client: httpx.AsyncClient | None = None
_lock = asyncio.Lock()
_last_request = 0.0


class PSXError(Exception):
    pass


def client() -> httpx.AsyncClient:
    global _client
    if _client is None:
        _client = httpx.AsyncClient(
            base_url=BASE_URL,
            timeout=20.0,
            headers={"User-Agent": settings.user_agent},
            follow_redirects=True,
        )
    return _client


async def fetch(path: str, max_age_minutes: int) -> str:
    url = BASE_URL + path
    cached = db.get_cached_page(url, max_age_minutes)
    if cached is not None:
        return cached

    global _last_request
    async with _lock:  # one request at a time, spaced out
        wait = settings.request_delay_seconds - (time.monotonic() - _last_request)
        if wait > 0:
            await asyncio.sleep(wait)
        try:
            resp = await client().get(path)
        finally:
            _last_request = time.monotonic()

    if resp.status_code == 404:
        raise PSXError(f"Not found on PSX: {path}")
    if resp.status_code != 200:
        raise PSXError(f"PSX returned HTTP {resp.status_code} for {path}")
    db.put_cached_page(url, resp.text)
    return resp.text


MAX_PDF_BYTES = 25 * 1024 * 1024


async def fetch_pdf(url: str) -> bytes:
    """Download an announcement PDF. Not cached here: callers store what they read from it."""
    if not url.startswith(BASE_URL + "/download/"):
        raise PSXError(f"Refusing to fetch non-PSX document: {url}")
    resp = await _download(url[len(BASE_URL):])
    if len(resp.content) > MAX_PDF_BYTES or not resp.content.startswith(b"%PDF"):
        raise PSXError(f"Not a usable PDF: {url}")
    return resp.content


async def fetch_image(name: str) -> bytes:
    """Download an announcement's page image, e.g. 289591-1.gif."""
    if not re.fullmatch(r"[\w-]+\.gif", name):
        raise PSXError(f"Not an announcement image: {name}")
    resp = await _download(f"/download/image/{name}")
    if len(resp.content) > MAX_PDF_BYTES or not resp.content.startswith(b"GIF8"):
        raise PSXError(f"Not a usable image: {name}")
    return resp.content


async def _download(path: str) -> httpx.Response:
    global _last_request
    async with _lock:
        wait = settings.request_delay_seconds - (time.monotonic() - _last_request)
        if wait > 0:
            await asyncio.sleep(wait)
        try:
            resp = await client().get(path)
        finally:
            _last_request = time.monotonic()
    if resp.status_code != 200:
        raise PSXError(f"PSX returned HTTP {resp.status_code} for {path}")
    return resp


async def get_company(symbol: str) -> CompanyPage:
    html = await fetch(f"/company/{symbol.upper()}", settings.company_cache_minutes)
    page = parse_company(symbol, html)
    if page.name is None:
        raise PSXError(f"Unknown symbol: {symbol}")
    return page


async def get_index(index: str = "KSE100") -> list[IndexRow]:
    html = await fetch(f"/indices/{index}", settings.index_cache_minutes)
    rows = parse_index(html)
    if not rows:
        raise PSXError(f"No constituents parsed for index {index}")
    return rows

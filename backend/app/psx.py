"""Fetch pages from the PSX Data Portal with caching and a polite rate limit."""

from __future__ import annotations

import asyncio
import logging
import re
import time
from collections.abc import Callable
from datetime import datetime, timezone

import httpx

from . import db
from .config import settings
from .parser import BASE_URL, CompanyPage, IndexRow, parse_company, parse_index

log = logging.getLogger(__name__)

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


async def fetch(path: str, max_age_minutes: int, *, stale_ok: bool = False, urgent: bool = False) -> str:
    """A PSX page, from the stored copy while it is younger than max_age_minutes.

    stale_ok: when the stored copy is older, return it at once and fetch a fresh
    one in the background, so a visitor never waits on PSX for prices.
    urgent: go ahead of background work (the company-by-company refresh) in the queue.
    """
    url = BASE_URL + path
    cached = db.get_cached_page_any_age(url)
    if cached is not None:
        body, fetched_at = cached
        if _age_seconds(fetched_at) < max_age_minutes * 60:
            return body
        if stale_ok:
            _fetch_shared(path, urgent)
            return body
    # Shielded: a visitor leaving mustn't cancel a fetch others are waiting on too.
    return await asyncio.shield(_fetch_shared(path, urgent))


async def refresh(path: str, min_age_seconds: float) -> bool:
    """Fetch a page now, unless the stored copy is younger than min_age_seconds. True if fetched."""
    fetched_at = db.cached_page_time(BASE_URL + path)
    if fetched_at is not None and _age_seconds(fetched_at) < min_age_seconds:
        return False
    await asyncio.shield(_fetch_shared(path, urgent=True))
    return True


def fetched_at(path: str) -> datetime | None:
    return db.cached_page_time(BASE_URL + path)


def updating(path: str) -> bool:
    """True while a fresh copy of the page is being fetched."""
    return path in _inflight


def _age_seconds(t: datetime) -> float:
    return (datetime.now(timezone.utc) - t).total_seconds()


# One fetch per page at a time: everyone who wants it waits on the same one.
_inflight: dict[str, asyncio.Task[str]] = {}


def _fetch_shared(path: str, urgent: bool) -> asyncio.Task[str]:
    task = _inflight.get(path)
    if task is None:
        task = asyncio.create_task(_fetch_and_store(path, urgent))
        _inflight[path] = task
        task.add_done_callback(lambda t: _finished(path, t))
    return task


# Told the path whenever a fetch of a page ends, whether it worked or not (see service.py).
fetch_listeners: list[Callable[[str], None]] = []


def _finished(path: str, task: asyncio.Task[str]) -> None:
    _inflight.pop(path, None)  # first, so listeners see it is no longer updating
    if not task.cancelled() and (exc := task.exception()) is not None:
        log.warning("fetching %s failed: %s", path, exc)  # also seen by whoever awaited it
    for listener in fetch_listeners:
        try:
            listener(path)
        except Exception:
            log.exception("fetch listener failed for %s", path)


async def _fetch_and_store(path: str, urgent: bool) -> str:
    resp = await _get(path, urgent)
    if resp.status_code == 404:
        raise PSXError(f"Not found on PSX: {path}")
    if resp.status_code != 200:
        raise PSXError(f"PSX returned HTTP {resp.status_code} for {path}")
    db.put_cached_page(BASE_URL + path, resp.text)
    return resp.text


_urgent_waiting = 0


async def _get(path: str, urgent: bool = False) -> httpx.Response:
    """One request at a time, spaced out to be polite to PSX. Urgent ones skip the queue."""
    global _last_request, _urgent_waiting
    if urgent:
        _urgent_waiting += 1
    try:
        while True:
            async with _lock:
                if urgent or not _urgent_waiting:
                    wait = settings.request_delay_seconds - (time.monotonic() - _last_request)
                    if wait > 0:
                        await asyncio.sleep(wait)
                    try:
                        return await client().get(path)
                    except httpx.HTTPError as exc:
                        raise PSXError(f"Could not reach PSX: {exc}") from exc
                    finally:
                        _last_request = time.monotonic()
            await asyncio.sleep(0.05)  # an urgent request is waiting: let it have the lock
    finally:
        if urgent:
            _urgent_waiting -= 1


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
    resp = await _get(path)
    if resp.status_code != 200:
        raise PSXError(f"PSX returned HTTP {resp.status_code} for {path}")
    return resp


async def get_company(symbol: str) -> CompanyPage:
    html = await fetch(f"/company/{symbol.upper()}", settings.company_cache_minutes)
    page = parse_company(symbol, html)
    if page.name is None:
        raise PSXError(f"Unknown symbol: {symbol}")
    return page


_parsed: dict[str, tuple[int, list[IndexRow]]] = {}


def index_path(index: str) -> str:
    return f"/indices/{index}"


async def get_index(index: str = "KSE100", *, stale_ok: bool = False, max_age_minutes: int | None = None) -> list[IndexRow]:
    """An index's members and today's prices. stale_ok: see fetch (for pages people look at,
    not for alerts or scoring, which need the latest prices)."""
    path = index_path(index)
    html = await fetch(path, max_age_minutes or settings.index_cache_minutes, stale_ok=stale_ok, urgent=True)
    # Parsing a long index page is slow enough to matter on every visit: parse each copy once.
    key = hash(html)
    parsed = _parsed.get(path)
    if parsed is None or parsed[0] != key:
        parsed = _parsed[path] = (key, parse_index(html))
    rows = list(parsed[1])
    if not rows:
        raise PSXError(f"No constituents parsed for index {index}")
    return rows

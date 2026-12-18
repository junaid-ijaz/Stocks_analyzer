"""Read a Shopify shop's products: name, link, picture, price and, when marked down, the original price."""

from __future__ import annotations

import asyncio
import re
from typing import Any

import httpx

from .brands import Brand
from .config import settings

PAGE_SIZE = 250  # Shopify's most a page
THUMB_WIDTH = 360  # Shopify's image server resizes on request: small pictures, light pages

# Which part of the shop a product is in, from its type, tags and name. First match wins:
# "girls' sandals" is kids, a "men's towel" is home.
_SECTION_WORDS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("kids", re.compile(r"\b(kids?|boys?|girls?|toddlers?|infants?|bab(y|ies)|juniors?|newborn)\b")),
    ("shoes", re.compile(r"\b(shoes?|sandals?|slippers?|sneakers?|heels?|pumps?|loafers?|boots?|chappals?|khussas?|footwear|kolhapuris?|peshawaris?|moccasins?|flip ?flops?|trainers?|slides?|mules?|joggers?)\b")),
    ("home", re.compile(r"\b(bed ?sheets?|bed ?linen|duvets?|quilts?|pillows?|cushions?|curtains?|towels?|comforters?|home|table ?cloths?|blankets?|mattress\w*|bath ?robes?|throws?)\b")),
    ("men", re.compile(r"\b(men|mens|men's|man|gents|male|menswear)\b")),
    ("women", re.compile(r"\b(women|womens|women's|woman|ladies|female|womenswear|unstitched|pret|rtw|dupattas?|lawn|kurtis?|lehengas?|sarees?|abayas?)\b")),
)


def section_of(product: dict[str, Any], brand: Brand) -> str:
    text = " ".join([product.get("product_type") or "", " ".join(product.get("tags") or []), product.get("title") or ""]).lower()
    for section, words in _SECTION_WORDS:
        if section in brand.sections and words.search(text):
            return section
    return brand.sections[0]


def _money(value: Any) -> float | None:
    try:
        n = float(value)
    except (TypeError, ValueError):
        return None
    return n if n > 0 else None


def thumbnail(src: str | None) -> str | None:
    if not src:
        return None
    return f"{src}{'&' if '?' in src else '?'}width={THUMB_WIDTH}"


def parse(product: dict[str, Any], brand: Brand) -> dict[str, Any] | None:
    """One product as we keep it, priced at its best available offer. None if it has no price."""
    variants = product.get("variants") or []
    in_stock = [v for v in variants if v.get("available")]
    best = None  # (off, price, was)
    for v in in_stock or variants:
        price, was = _money(v.get("price")), _money(v.get("compare_at_price"))
        if price is None:
            continue
        off = 1 - price / was if was and was > price else 0.0
        if best is None or (off, -price) > (best[0], -best[1]):
            best = (off, price, was if off else None)
    if best is None:
        return None
    images = product.get("images") or []
    return {
        "id": product.get("id"),
        "title": (product.get("title") or "").strip(),
        "url": f"{brand.url}/products/{product.get('handle')}",
        "image": thumbnail(images[0].get("src") if images else None),
        "section": section_of(product, brand),
        "price": best[1],
        "was": best[2],
        "off": round(best[0], 4),
        "available": bool(in_stock),
    }


SLOW_DOWN_TRIES = 3  # asked to slow down three times running: stop, and finish next round


class SlowedDown(Exception):
    """The shop keeps saying "too many requests". We respect that and come back next round."""


async def _page(client: httpx.AsyncClient, brand: Brand, page: int) -> httpx.Response:
    """One page. When the shop asks us to slow down (429), wait as long as it says, or longer each time."""
    for attempt in range(SLOW_DOWN_TRIES):
        res = await client.get(f"{brand.url}/products.json", params={"limit": PAGE_SIZE, "page": page})
        if res.status_code != 429:
            res.raise_for_status()
            return res
        try:
            wait = float(res.headers.get("Retry-After", ""))
        except ValueError:
            wait = 0
        if attempt < SLOW_DOWN_TRIES - 1:
            await asyncio.sleep(max(wait, settings.slow_down_seconds * 2**attempt))
    raise SlowedDown(f"{brand.name} asked us to slow down at page {page}")


async def products(client: httpx.AsyncClient, brand: Brand) -> tuple[list[dict[str, Any]], bool]:
    """Every product in the brand's shop, a page at a time with a pause between pages, and whether
    the list is complete: if the shop asks us to stop part way, we keep the pages we have."""
    found: list[dict[str, Any]] = []
    for page in range(1, settings.max_pages + 1):
        try:
            res = await _page(client, brand, page)
        except SlowedDown:
            if not found:
                raise
            return found, False
        batch = res.json().get("products") or []
        found += filter(None, (parse(p, brand) for p in batch))
        if len(batch) < PAGE_SIZE:
            break
        await asyncio.sleep(settings.request_delay_seconds)
    return found, True

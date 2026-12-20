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

# Who a product is for, from its type, tags and name. First match wins: "girls' kurta" is kids.
_SECTION_WORDS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("kids", re.compile(r"\b(kids?|boys?|girls?|toddlers?|infants?|bab(y|ies)|juniors?|newborn)\b")),
    ("men", re.compile(r"\b(men|mens|men's|man|gents|male|menswear)\b")),
    ("women", re.compile(r"\b(women|womens|women's|woman|ladies|female|womenswear|unstitched|pret|rtw|dupattas?|lawn|kurtis?|lehengas?|sarees?|abayas?)\b")),
)

# We follow clothes only: shoes, homeware, scent, jewellery, bags and the like are left out.
# Read from the product's type and name, not its tags: shops tag clothes with "matching bag" and so on.
_NOT_CLOTHES = re.compile(
    r"\b(shoes?|sandals?|slippers?|sneakers?|heels?|pumps?|loafers?|boots?|chappals?|khussas?|footwear|kolhapuris?|peshawaris?|moccasins?|flip ?flops?|mules?|"
    r"bed ?sheets?|bed ?linen|duvets?|quilts?|pillows?|cushions?|curtains?|towels?|comforters?|home|table ?cloths?|blankets?|mattress\w*|throws?|candles?|"
    r"fragrances?|perfumes?|attars?|eau de|body ?mists?|deodorants?|colognes?|cosmetics?|make ?up|lipsticks?|nail ?paints?|skin ?care|lotions?|soaps?|"
    r"jewell?e?ry|earrings?|necklaces?|bracelets?|bangles?|rings?|pendants?|anklets?|"
    r"bags?|handbags?|clutch(es)?|wallets?|totes?|backpacks?|pouch(es)?|belts?|watches?|sunglasses|gift ?cards?)\b"
)


def is_clothing(product: dict[str, Any]) -> bool:
    return not _NOT_CLOTHES.search(f"{product.get('product_type') or ''} {product.get('title') or ''}".lower())


def section_of(product: dict[str, Any], brand: Brand) -> str:
    text = " ".join([product.get("product_type") or "", " ".join(product.get("tags") or []), product.get("title") or ""]).lower()
    for section, words in _SECTION_WORDS:
        if section in brand.sections and words.search(text):
            return section
    return brand.sections[0]


_CODE = re.compile(r"\s*[|/-]\s*[A-Z0-9]+(?:-[A-Z0-9]+){2,}\s*$")  # "… | JJLT-S-24-365": a stock code


def clean_title(title: str) -> str:
    """Product names as people read them: no stock codes, and not shouted in capitals."""
    t = _CODE.sub("", title.strip()).strip()
    letters = [c for c in t if c.isalpha()]
    if letters and sum(c.isupper() for c in letters) / len(letters) > 0.8:
        t = " ".join(w if len(w) <= 3 and w.isupper() and not w.isalpha() else w.capitalize() for w in t.split())
    return t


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
    """One product as we keep it, priced at its best available offer. None if it has no price or isn't clothing."""
    if not is_clothing(product):
        return None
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
        "handle": product.get("handle"),
        "title": clean_title(product.get("title") or ""),
        "product_type": (product.get("product_type") or "").strip() or None,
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

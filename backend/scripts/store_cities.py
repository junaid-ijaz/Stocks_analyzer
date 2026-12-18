"""Find the cities where each brand has its own shops, from the store list on its own site, and save them
to app/stores.json for the site's city filter. Run it now and then (shops open and close slowly):

    uv run python scripts/store_cities.py

How it reads a brand: its pages sitemap names a store-list page (store-locator, our-stores, outlets...).
A city counts when that page names it more often than the brand's home page does, so an address in the
footer doesn't count, or when the page links to a page for that city's shops (/pages/karachi-stores).
Stockist lists ("retailers") don't count: other people's shops don't run the brand's sale. A brand
whose list we can't read is saved with no cities, which the site shows as "not known", never as none.
It reads at most five pages a brand, two seconds apart, as FairlightValue, and obeys robots.txt."""

from __future__ import annotations

import asyncio
import json
import re
import sys
from datetime import date
from pathlib import Path
from urllib.robotparser import RobotFileParser

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.brands import BRANDS, Brand  # noqa: E402
from app.config import settings  # noqa: E402
from app.stores import CITIES, PATH  # noqa: E402

PAGE = re.compile(r"stor(e|es)[-_]?(locat|finder)|locat|outlet|branch|find-?(us|store)|our-stores?$|^stores$"
                  r"|select-store|retail-location", re.I)
SKIP = re.compile(r"retailer|history|story|polic|hours|offer", re.I)

# Store lists that only load in a browser: what the page itself says isn't the list.
UNREADABLE = {"outfitters"}


def count(city: str, text: str) -> int:
    return len(re.findall(r"\b" + re.escape(city) + r"\b", text, re.I))


def city_links(city: str, html: str) -> bool:
    return bool(re.search(r"/pages/" + re.escape(city.lower().replace(" ", "-")) + r"-(stores?|outlets?)\b", html, re.I))


async def read(client: httpx.AsyncClient, gate: asyncio.Semaphore, brand: Brand) -> tuple[str, list[str], str | None]:
    async with gate:
        if brand.slug in UNREADABLE:
            return brand.slug, [], None
        robots = RobotFileParser()
        robots.parse((await client.get(brand.url + "/robots.txt")).text.splitlines())
        index = (await client.get(brand.url + "/sitemap.xml")).text
        maps = [u.replace("&amp;", "&") for u in re.findall(r"<loc>([^<]*sitemap_pages[^<]*)</loc>", index)]
        if not maps:
            return brand.slug, [], None
        urls = re.findall(r"<loc>([^<]+)</loc>", (await client.get(maps[0])).text)
        pages = [u for u in urls if PAGE.search(u.rsplit("/", 1)[-1]) and not SKIP.search(u.rsplit("/", 1)[-1])][:4]
        pages = [u for u in pages if robots.can_fetch(settings.user_agent, u)]
        if not pages:
            return brand.slug, [], None
        home = re.sub(r"<[^>]+>", " ", (await client.get(brand.url + "/")).text)
        found: set[str] = set()
        for url in pages:
            await asyncio.sleep(2)
            html = (await client.get(url)).text
            text = re.sub(r"<[^>]+>", " ", html)
            found |= {c for c in CITIES if count(c, text) > count(c, home) or city_links(c, html)}
        return brand.slug, sorted(found, key=CITIES.index), pages[0]


async def main() -> None:
    gate = asyncio.Semaphore(8)
    headers = {"User-Agent": settings.user_agent}
    async with httpx.AsyncClient(timeout=20, follow_redirects=True, headers=headers) as client:
        results = await asyncio.gather(*(read(client, gate, b) for b in BRANDS), return_exceptions=True)
    brands = {}
    for brand, result in zip(BRANDS, results):
        if isinstance(result, BaseException):
            print(f"{brand.slug}: couldn't read ({type(result).__name__})")
            continue
        slug, cities, source = result
        brands[slug] = {"cities": cities, "source": source}
        print(f"{slug}: {', '.join(cities) or 'not known'}")
    PATH.write_text(json.dumps({"checked": date.today().isoformat(), "brands": brands}, indent=1) + "\n")
    print(f"{sum(1 for b in brands.values() if b['cities'])} of {len(BRANDS)} brands have known cities")


if __name__ == "__main__":
    asyncio.run(main())

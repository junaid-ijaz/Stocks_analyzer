from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager
from typing import Any, Literal

from fastapi import FastAPI, HTTPException, Query, Response
from fastapi.middleware.cors import CORSMiddleware

from . import collector, db, metals
from .brands import BRANDS, BY_SLUG, Brand

logging.basicConfig(level=logging.INFO)

Section = Literal["women", "men", "kids", "shoes", "home"]
STATUS_ORDER = {"sale": 0, "few": 1, "none": 2, None: 3}


@asynccontextmanager
async def lifespan(app: FastAPI):
    db.conn()
    task = asyncio.create_task(collector.keep_fresh())
    yield
    task.cancel()


app = FastAPI(title="Fairlight Value API", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:3000"], allow_methods=["GET"], allow_headers=["*"])


def brand_view(brand: Brand, saved: dict[str, Any] | None, since: dict[str, Any] | None, deals: bool = False) -> dict[str, Any]:
    """A brand and its latest sale. Without `deals`, its products are left out: the list stays small."""
    summary = dict((saved or {}).get("summary") or {})
    found_deals = summary.pop("deals", [])
    return {
        "slug": brand.slug,
        "name": brand.name,
        "url": brand.url,
        "sections": list(brand.sections),
        "checked_at": (saved or {}).get("checked_at"),
        "failing": bool((saved or {}).get("error")),
        "sale": summary or None,  # None: not read yet
        "since": since,
        **({"deals": found_deals} if deals else {}),
    }


def ordered(views: list[dict[str, Any]]) -> list[dict[str, Any]]:
    def key(v: dict[str, Any]):
        s = v["sale"] or {}
        return (STATUS_ORDER[s.get("status")], -s.get("max_off", 0), -s.get("on_sale_items", 0), v["name"])
    return sorted(views, key=key)


@app.get("/api/health")
async def health():
    return {"ok": True}


@app.get("/api/sales")
async def sales(response: Response):
    """Every brand we follow, those on sale first, biggest discount first."""
    saved, since = db.statuses(), db.current_sales()
    views = ordered([brand_view(b, saved.get(b.slug), since.get(b.slug)) for b in BRANDS])
    checked = [v["checked_at"] for v in views if v["checked_at"]]
    response.headers["Cache-Control"] = "public, max-age=300"
    return {"brands": views, "checked_at": max(checked) if checked else None}


@app.get("/api/deals")
async def deals(
    response: Response,
    section: Section | None = None,
    per_brand: int = Query(4, ge=1, le=60),
    limit: int = Query(24, ge=1, le=1000),
):
    """The biggest discounts across every brand, a few from each so one brand can't fill the page."""
    found: list[dict[str, Any]] = []
    for slug, saved in db.statuses().items():
        brand = BY_SLUG.get(slug)
        if brand is None or not saved["summary"]:
            continue
        mine = [d for d in saved["summary"]["deals"] if section is None or d["section"] == section]
        found += [{**d, "brand_name": brand.name} for d in mine[:per_brand]]
    found.sort(key=lambda d: (-d["off"], d["price"]))
    response.headers["Cache-Control"] = "public, max-age=300"
    return {"deals": found[:limit]}


@app.get("/api/brands/{slug}")
async def brand(slug: str, response: Response):
    """One brand: its sale now, its best deals and the sales we've seen it hold."""
    b = BY_SLUG.get(slug)
    if b is None:
        raise HTTPException(404, "We don't follow that brand")
    view = brand_view(b, db.statuses().get(slug), db.current_sales().get(slug), deals=True)
    response.headers["Cache-Control"] = "public, max-age=300"
    return {**view, "history": db.sale_periods(slug)}


@app.get("/api/metals")
async def metal_prices(response: Response):
    """Gold and silver in rupees per tola, from world prices, for the zakat calculator."""
    found = await metals.prices()
    if found is None:
        raise HTTPException(503, "Gold and silver prices are unavailable right now")
    response.headers["Cache-Control"] = "public, max-age=600"
    return found

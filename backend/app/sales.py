"""Is a brand on sale, and how good is the sale? Worked out from its products' prices alone."""

from __future__ import annotations

from statistics import median
from typing import Any

from .brands import SECTIONS, Brand

MIN_OFF = 0.05  # less than 5% off is rounding, not a sale
MAX_OFF = 0.90  # more than 90% off is nearly always a wrong original price in the shop: left out
# A brand is "on sale" when it has marked down at least this many products and this share of them.
# Fewer is "a few markdowns": an outlet rack, not a sale worth a trip.
SALE_ITEMS, SALE_SHARE = 20, 0.10
BUCKETS = ((0.05, 0.20), (0.20, 0.30), (0.30, 0.40), (0.40, 0.50), (0.50, 1.0))
DEALS_KEPT = 60  # best deals kept for each brand


def pct(x: float) -> int:
    return round(x * 100)


def summarise(brand: Brand, items: list[dict[str, Any]]) -> dict[str, Any]:
    """The brand's sale today, and its best deals."""
    stock = [i for i in items if i["available"]] or items
    reduced = [i for i in stock if MIN_OFF <= i["off"] <= MAX_OFF]
    offs = sorted(i["off"] for i in reduced)
    if len(reduced) >= SALE_ITEMS and len(reduced) >= SALE_SHARE * len(stock):
        status = "sale"
    elif reduced:
        status = "few"
    else:
        status = "none"

    sections = []
    for name in SECTIONS:
        mine = [i for i in reduced if i["section"] == name]
        if mine:
            sections.append({"name": name, "items": len(mine), "max_off": pct(max(i["off"] for i in mine))})

    deals = sorted(reduced, key=lambda i: (-i["off"], i["price"]))[:DEALS_KEPT]
    return {
        "status": status,
        "items": len(stock),
        "on_sale_items": len(reduced),
        "share": round(len(reduced) / len(stock), 3) if stock else 0,
        "max_off": pct(offs[-1]) if offs else 0,
        "typical_off": pct(median(offs)) if offs else 0,
        # How the discounts spread out: "most things are 30-40% off".
        "buckets": [{"from": pct(lo), "to": pct(hi), "items": sum(lo <= o < hi for o in offs)} for lo, hi in BUCKETS],
        "sections": sections,
        "deals": [{**d, "brand": brand.slug} for d in deals],
    }

"""Every product we've seen and its price over time: saved on each read of a shop, served as product pages."""

from __future__ import annotations

import sqlite3
from typing import Any

from . import db, history
from .brands import BY_SLUG
from .sales import MAX_OFF, MIN_OFF

MORE = 8  # other reduced pieces from the same brand shown on a product page

_UPSERT = (
    "INSERT INTO products (slug, pid, handle, title, image, section, product_type, price, was, available, first_seen, last_seen) "
    "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) "
    "ON CONFLICT(slug, pid) DO UPDATE SET handle = excluded.handle, title = excluded.title, image = excluded.image, "
    "section = excluded.section, product_type = excluded.product_type, price = excluded.price, was = excluded.was, "
    "available = excluded.available, last_seen = excluded.last_seen, gone_at = NULL"
)


def save(slug: str, items: list[dict[str, Any]], when: str, complete: bool) -> int:
    """Saves what we read of a shop: each product as it is now, and a price row when its price changed.
    Only a complete read can show a product has gone: a partial one just didn't reach it.
    Returns how many prices changed (new products included)."""
    seen = {int(i["id"]): i for i in items if i.get("id") and i.get("handle")}  # a product listed twice counts once
    with db.transaction() as c:
        known = {r["pid"]: (r["price"], r["was"]) for r in c.execute("SELECT pid, price, was FROM products WHERE slug = ?", (slug,))}
        c.executemany(_UPSERT, [
            (slug, pid, i["handle"], i["title"], i["image"], i["section"], i.get("product_type"), i["price"], i["was"], int(i["available"]), when, when)
            for pid, i in seen.items()
        ])
        changed = [pid for pid, i in seen.items() if known.get(pid) != (i["price"], i["was"])]
        c.executemany("INSERT INTO prices (slug, pid, at, price, was) VALUES (?, ?, ?, ?, ?)",
                      [(slug, pid, when, seen[pid]["price"], seen[pid]["was"]) for pid in changed])
        # The discount check only changes when the price does: it looks at the month before the markdown.
        c.executemany("UPDATE products SET check_status = ?, regular = ? WHERE slug = ? AND pid = ?",
                      [(*_check(c, slug, pid, seen[pid], pid in known), slug, pid) for pid in changed])
        if complete:
            c.execute("UPDATE products SET gone_at = ? WHERE slug = ? AND last_seen < ? AND gone_at IS NULL", (when, slug, when))
    return len(changed)


def _check(c: sqlite3.Connection, slug: str, pid: int, item: dict[str, Any], known: bool) -> tuple[str | None, float | None]:
    if not known:  # first seen: no history to check against
        return ("unknown" if history.reduced(item) else None), None
    rows = [dict(r) for r in c.execute("SELECT at, price, was FROM prices WHERE slug = ? AND pid = ? ORDER BY at", (slug, pid))]
    found = history.check(rows)
    return (found["status"], found["regular"]) if found else (None, None)


def view(r: sqlite3.Row | dict[str, Any]) -> dict[str, Any]:
    """A product as the website shows it."""
    brand = BY_SLUG[r["slug"]]
    return {
        "brand": brand.slug,
        "brand_name": brand.name,
        "handle": r["handle"],
        "title": r["title"],
        "url": f"{brand.url}/products/{r['handle']}",
        "image": r["image"],
        "section": r["section"],
        "product_type": r["product_type"],
        "price": r["price"],
        "was": r["was"],
        "off": round(history.off(r["price"], r["was"]), 4),
        "available": bool(r["available"]),
        "gone": r["gone_at"] is not None,
        "first_seen": r["first_seen"],
        "last_seen": r["last_seen"],
    }


# Reduced by a believable amount: the same rule the sales use (5% to 90% off).
_REDUCED = f"was IS NOT NULL AND price <= was * {1 - MIN_OFF} AND price >= was * {1 - MAX_OFF}"


def page(slug: str, handle: str) -> dict[str, Any] | None:
    """One product's page: as it is now, every price we've seen, what they add up to, and more like it."""
    if slug not in BY_SLUG:
        return None
    rows = db.execute("SELECT * FROM products WHERE slug = ? AND handle = ? ORDER BY last_seen DESC LIMIT 1", (slug, handle))
    if not rows:
        return None
    p = rows[0]
    prices = [dict(r) for r in db.execute("SELECT at, price, was FROM prices WHERE slug = ? AND pid = ? ORDER BY at", (slug, p["pid"]))]
    more = db.execute(
        f"SELECT * FROM products WHERE slug = ? AND section = ? AND pid != ? AND available = 1 AND gone_at IS NULL AND {_REDUCED} "
        "ORDER BY price / was, price LIMIT ?", (slug, p["section"], p["pid"], MORE))
    return {
        **view(p),
        "history": prices,
        "stats": history.stats(prices, p["first_seen"], db.now_iso()) if prices else None,
        "check": history.check(prices),
        "more": [view(r) for r in more],
    }


_LISTED = "gone_at IS NULL AND available = 1"


def count() -> int:
    """How many product pages are worth listing for search engines: those still in a shop and in stock."""
    return db.execute(f"SELECT COUNT(*) AS n FROM products WHERE {_LISTED}")[0]["n"]


def listed(offset: int, limit: int) -> list[dict[str, Any]]:
    """Product pages for the sitemap, in a steady order so each sitemap file keeps its pages."""
    rows = db.execute(f"SELECT slug, handle, last_seen FROM products WHERE {_LISTED} ORDER BY slug, pid LIMIT ? OFFSET ?", (limit, offset))
    return [dict(r) for r in rows if r["slug"] in BY_SLUG]


def caught(limit: int) -> list[dict[str, Any]]:
    """Pieces whose "was" price is well above what they sold for before the sale, the biggest gaps first."""
    rows = db.execute(
        f"SELECT * FROM products WHERE check_status = 'inflated' AND {_LISTED} AND {_REDUCED} AND regular > 0 "
        "ORDER BY was / regular DESC LIMIT ?", (limit * 2,))
    out = []
    for r in rows:
        if r["slug"] in BY_SLUG:
            out.append({**view(r), "regular": r["regular"], "real_off": round(history.off(r["price"], r["regular"]), 4)})
    return out[:limit]

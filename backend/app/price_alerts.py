"""Price alerts on one product: "tell me when this drops below Rs 3,000".

After each read of a shop (collector.check) we look at that brand's alerts: a product in stock at or below its
alert's target gets one email, and a notification on each device the person said yes on. We tell them again
only if it drops further, or if it goes back above the target and then comes down again."""

from __future__ import annotations

import html
import logging
import secrets
from typing import Any

from . import db, products, push
from .brands import BY_SLUG
from .config import settings
from .shopify import clean_title

log = logging.getLogger(__name__)
MAX_PER_USER = 100


class Unclear(ValueError):
    """The alert can't be set: the message says why."""


def _product(slug: str, handle: str):
    rows = db.execute("SELECT * FROM products WHERE slug = ? AND handle = ? ORDER BY last_seen DESC LIMIT 1", (slug, handle))
    return rows[0] if rows else None


def set_alert(user_id: int, slug: str, handle: str, target: float) -> dict[str, Any]:
    """Watch a product, or change the price to watch for. The target must be below today's price."""
    p = _product(slug, handle) if slug in BY_SLUG else None
    if p is None:
        raise LookupError("We haven't seen that product")
    if p["gone_at"] is not None:
        raise Unclear("This piece is no longer in the shop.")
    target = round(float(target))
    if not 0 < target < p["price"]:
        raise Unclear(f"Choose a price below today's, Rs {p['price']:,.0f}.")
    count = db.execute("SELECT COUNT(*) FROM product_alerts WHERE user_id = ?", (user_id,))[0][0]
    exists = db.execute("SELECT 1 FROM product_alerts WHERE user_id = ? AND slug = ? AND pid = ?", (user_id, slug, p["pid"]))
    if not exists and count >= MAX_PER_USER:
        raise Unclear(f"You can watch up to {MAX_PER_USER} pieces. Stop one on your alerts page first.")
    db.execute(
        "INSERT INTO product_alerts (user_id, slug, pid, target, token, created_at) VALUES (?, ?, ?, ?, ?, ?) "
        "ON CONFLICT(user_id, slug, pid) DO UPDATE SET target = excluded.target, sent_at = NULL, sent_price = NULL",
        (user_id, slug, p["pid"], target, secrets.token_urlsafe(24), db.now_iso()),
    )
    return {"slug": slug, "handle": handle, "target": target}


def remove_alert(user_id: int, slug: str, handle: str) -> None:
    p = _product(slug, handle)
    if p is not None:
        db.execute("DELETE FROM product_alerts WHERE user_id = ? AND slug = ? AND pid = ?", (user_id, slug, p["pid"]))


def user_alerts(user_id: int) -> list[dict[str, Any]]:
    """The pieces someone watches, with each one as it is now."""
    rows = db.execute(
        "SELECT a.target, a.created_at, a.sent_at, p.* FROM product_alerts a JOIN products p ON p.slug = a.slug AND p.pid = a.pid "
        "WHERE a.user_id = ? ORDER BY a.created_at DESC", (user_id,))
    return [{**products.view(r), "target": r["target"], "alert_created_at": r["created_at"], "alert_sent_at": r["sent_at"]}
            for r in rows if r["slug"] in BY_SLUG]


def stop_by_token(token: str) -> str | None:
    """The "stop this alert" link in an email. Returns the product's name, if it was found."""
    rows = db.execute("SELECT p.title FROM product_alerts a JOIN products p ON p.slug = a.slug AND p.pid = a.pid WHERE a.token = ?", (token,))
    if not rows:
        return None
    db.execute("DELETE FROM product_alerts WHERE token = ?", (token,))
    return clean_title(rows[0]["title"])


def check(slug: str) -> int:
    """After a read of this brand's shop: tell everyone whose piece is now at or below their price.
    Returns how many were told."""
    brand = BY_SLUG.get(slug)
    if brand is None:
        return 0
    # Back above the target: the next time it comes down counts as new.
    db.execute(
        "UPDATE product_alerts SET sent_price = NULL WHERE slug = ? AND sent_price IS NOT NULL AND "
        "(SELECT price FROM products p WHERE p.slug = product_alerts.slug AND p.pid = product_alerts.pid) > target", (slug,))
    due = db.execute(
        "SELECT a.id, a.user_id, a.target, a.token, u.email, u.name, p.* FROM product_alerts a "
        "JOIN products p ON p.slug = a.slug AND p.pid = a.pid JOIN users u ON u.id = a.user_id "
        "WHERE a.slug = ? AND p.available = 1 AND p.gone_at IS NULL AND p.price <= a.target "
        "AND (a.sent_price IS NULL OR p.price < a.sent_price)", (slug,))
    now = db.now_iso()
    for a in due:
        view = products.view(a)
        subject, text, body = compose(view, a["target"], a["name"], a["token"])
        db.execute("INSERT INTO outbox (to_addr, subject, text, html, stop_url, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                   (a["email"], subject, text, body, stop_link(a["token"]), now))
        push.queue(a["user_id"], f"{brand.name}: now {_price(view['price'])}", f"{clean_title(view['title'])} is below your {_price(a['target'])}.",
                   page_url(view), image=view["image"], tag=f"product-{slug}-{a['pid']}")
        db.execute("UPDATE product_alerts SET sent_at = ?, sent_price = ? WHERE id = ?", (now, view["price"], a["id"]))
    if due:
        log.info("%s: queued %d price alert(s)", brand.name, len(due))
    return len(due)


def stop_link(token: str) -> str:
    return f"{settings.site_url}/alerts/off?token={token}"


def page_url(view: dict[str, Any]) -> str:
    return f"{settings.site_url}/p/{view['brand']}/{view['handle']}"


def _price(n: float) -> str:
    return f"Rs {n:,.0f}"


def compose(p: dict[str, Any], target: float, person: str | None, token: str) -> tuple[str, str, str]:
    """Subject, plain text and HTML for one price alert email."""
    site = settings.site_url
    page, stop, manage = page_url(p), stop_link(token), f"{site}/account"
    title = clean_title(p["title"])
    hello = f"Hi {person.split()[0]}," if person else "Hi,"
    was = f" (was {_price(p['was'])})" if p["was"] and p["off"] >= 0.05 else ""
    lead = f"{title} from {p['brand_name']} is now {_price(p['price'])}{was}, at or below the {_price(target)} you asked us to watch for."
    subject = f"Price drop: {title} is now {_price(p['price'])}"
    text = "\n".join([hello, "", lead, "", f"See it and its price history: {page}", f"Buy it at {p['brand_name']}: {p['url']}", "",
                      "Prices change fast, so check the brand's shop before you buy.", "",
                      f"Manage your alerts: {manage}", f"Stop this alert: {stop}", "", "Fairlight Value"])
    e = html.escape
    image = f'<img src="{e(p["image"])}" alt="" width="120" style="border-radius:12px;display:block;margin:20px 0 0">' if p["image"] else ""
    body = f"""<!doctype html><html><body style="margin:0;background:#faf7f2;font-family:Helvetica,Arial,sans-serif;color:#1c1917">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #e7dfd3;border-radius:16px">
<tr><td style="padding:32px">
<div style="font-family:Georgia,serif;font-size:20px">Fairlight <span style="font-size:11px;letter-spacing:3px;color:#a8875a">VALUE</span></div>
<p style="margin:28px 0 6px;font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#a3233a">Price drop</p>
<h1 style="margin:0;font-family:Georgia,serif;font-weight:normal;font-size:28px;line-height:1.2">{e(title)}: now {_price(p['price'])}</h1>
{image}
<p style="margin:16px 0 0;line-height:1.6;color:#3a3430">{e(hello)} {e(lead)}</p>
<p style="margin:24px 0"><a href="{e(page)}" style="display:inline-block;background:#1c1917;color:#faf7f2;text-decoration:none;padding:12px 22px;border-radius:999px;font-size:14px">See the price history</a>
<a href="{e(p['url'])}" style="margin-left:12px;color:#1c1917;font-size:14px">Buy at {e(p['brand_name'])} ↗</a></p>
<p style="margin:24px 0 0;font-size:13px;color:#736a61;line-height:1.6">Prices change fast, so check the brand's shop before you buy.</p>
</td></tr></table>
<p style="max-width:520px;margin:16px auto 0;font-size:12px;color:#a59d93;line-height:1.6">You asked us to tell you when this piece drops to {_price(target)}.
<a href="{e(manage)}" style="color:#736a61">Manage your alerts</a> · <a href="{e(stop)}" style="color:#736a61">Stop this alert</a></p>
</td></tr></table></body></html>"""
    return subject, text, body

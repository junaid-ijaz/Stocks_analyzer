"""Sale alerts: people follow brands, and we email them once when a brand they follow has a sale on
(at least as big as they asked for)."""

from __future__ import annotations

import html
import logging
import secrets
from typing import Any

from . import db, price_alerts, push
from .brands import BY_SLUG
from .config import settings
from .shopify import clean_title

log = logging.getLogger(__name__)
MIN_OFF_CHOICES = (0, 20, 30, 40, 50)


def user_alerts(user_id: int) -> list[dict[str, Any]]:
    rows = db.execute("SELECT slug, min_off, created_at FROM alerts WHERE user_id = ? ORDER BY created_at DESC", (user_id,))
    return [dict(r) for r in rows if r["slug"] in BY_SLUG]


def set_alert(user_id: int, slug: str, min_off: int) -> None:
    """Follow a brand, or change how big a sale must be. A sale already on that meets it counts as told:
    they can see it on the page, so the first email is for the next one."""
    db.execute(
        "INSERT INTO alerts (user_id, slug, min_off, token, created_at) VALUES (?, ?, ?, ?, ?) "
        "ON CONFLICT(user_id, slug) DO UPDATE SET min_off = excluded.min_off",
        (user_id, slug, min_off, secrets.token_urlsafe(24), db.now_iso()),
    )
    period = db.open_period(slug)
    if period and period["max_off"] >= min_off:
        alert_id = db.execute("SELECT id FROM alerts WHERE user_id = ? AND slug = ?", (user_id, slug))[0]["id"]
        db.execute("INSERT OR IGNORE INTO alerts_sent (alert_id, period_id, sent_at) VALUES (?, ?, ?)", (alert_id, period["id"], db.now_iso()))


def remove_alert(user_id: int, slug: str) -> None:
    db.execute("DELETE FROM alerts WHERE user_id = ? AND slug = ?", (user_id, slug))


def stop_by_token(token: str) -> str | None:
    """The "stop this alert" link in an email: no sign-in needed. Returns the brand's (or for a price alert,
    the product's) name, if it was found."""
    rows = db.execute("SELECT slug FROM alerts WHERE token = ?", (token,))
    if not rows:
        return price_alerts.stop_by_token(token)
    db.execute("DELETE FROM alerts WHERE token = ?", (token,))
    brand = BY_SLUG.get(rows[0]["slug"])
    return brand.name if brand else rows[0]["slug"]


def notify(slug: str, summary: dict[str, Any]) -> int:
    """After a brand's shop is read: queue an email to everyone following it whose threshold this sale
    meets and who hasn't heard about this sale yet. Returns how many were queued."""
    brand, period = BY_SLUG.get(slug), db.open_period(slug)
    if brand is None or period is None or summary.get("status") != "sale":
        return 0
    off = summary["max_off"]
    due = db.execute(
        "SELECT a.id, a.token, a.min_off, a.user_id, u.email, u.name FROM alerts a JOIN users u ON u.id = a.user_id "
        "WHERE a.slug = ? AND a.min_off <= ? AND NOT EXISTS (SELECT 1 FROM alerts_sent s WHERE s.alert_id = a.id AND s.period_id = ?)",
        (slug, off, period["id"]),
    )
    now = db.now_iso()
    for a in due:
        subject, text, body = compose(brand.name, slug, summary, a["name"], a["token"])
        db.execute("INSERT INTO outbox (to_addr, subject, text, html, stop_url, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                   (a["email"], subject, text, body, stop_link(a["token"]), now))
        db.execute("INSERT OR IGNORE INTO alerts_sent (alert_id, period_id, sent_at) VALUES (?, ?, ?)", (a["id"], period["id"], now))
        push.queue(a["user_id"], f"{brand.name} is on sale", f"Up to {off}% off, {summary['on_sale_items']:,} pieces reduced.",
                   f"{settings.site_url}/brands/{slug}", tag=f"sale-{slug}")
    if due:
        log.info("%s: queued %d sale alert(s)", brand.name, len(due))
    return len(due)


def stop_link(token: str) -> str:
    return f"{settings.site_url}/alerts/off?token={token}"


def _price(n: float) -> str:
    return f"Rs {n:,.0f}"


def compose(name: str, slug: str, s: dict[str, Any], person: str | None, token: str) -> tuple[str, str, str]:
    """Subject, plain text and HTML for one alert email."""
    site = settings.site_url
    page, stop, manage = f"{site}/brands/{slug}", stop_link(token), f"{site}/account"
    deals = s.get("deals", [])[:3]
    hello = f"Hi {person.split()[0]}," if person else "Hi,"
    lead = f"{name} has a sale on: up to {s['max_off']}% off, with {s['on_sale_items']:,} pieces reduced (typically {s['typical_off']}% off)."
    subject = f"{name} is on sale: up to {s['max_off']}% off"

    lines = [hello, "", lead, "", f"See the sale: {page}", ""]
    if deals:
        lines.append("The biggest cuts right now:")
        lines += [f"- {clean_title(d['title'])}: {_price(d['price'])} (was {_price(d['was'])}, {round(d['off'] * 100)}% off) {d['url']}" for d in deals]
        lines.append("")
    lines += ["Prices change fast in a sale, so check the brand's shop before you buy.", "",
              f"Manage your alerts: {manage}", f"Stop alerts for {name}: {stop}", "", "Fairlight Value"]
    text = "\n".join(lines)

    e = html.escape
    rows = "".join(
        f'<tr><td style="padding:10px 0;border-top:1px solid #e7dfd3"><a href="{e(d["url"])}" style="color:#1c1917;text-decoration:none">{e(clean_title(d["title"]))}</a><br>'
        f'<span style="color:#a3233a;font-weight:600">{_price(d["price"])}</span> <s style="color:#a59d93">{_price(d["was"])}</s> '
        f'<span style="color:#736a61">· {round(d["off"] * 100)}% off</span></td></tr>'
        for d in deals
    )
    body = f"""<!doctype html><html><body style="margin:0;background:#faf7f2;font-family:Helvetica,Arial,sans-serif;color:#1c1917">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #e7dfd3;border-radius:16px">
<tr><td style="padding:32px">
<div style="font-family:Georgia,serif;font-size:20px">Fairlight <span style="font-size:11px;letter-spacing:3px;color:#a8875a">VALUE</span></div>
<p style="margin:28px 0 6px;font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#a3233a">On sale now</p>
<h1 style="margin:0;font-family:Georgia,serif;font-weight:normal;font-size:30px;line-height:1.2">{e(name)}: up to {s['max_off']}% off</h1>
<p style="margin:16px 0 0;line-height:1.6;color:#3a3430">{e(hello)} {e(lead)}</p>
<p style="margin:24px 0"><a href="{e(page)}" style="display:inline-block;background:#1c1917;color:#faf7f2;text-decoration:none;padding:12px 22px;border-radius:999px;font-size:14px">See the sale</a></p>
{f'<p style="margin:24px 0 4px;font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#736a61">The biggest cuts</p><table role="presentation" width="100%" style="font-size:14px;line-height:1.5">{rows}</table>' if rows else ''}
<p style="margin:24px 0 0;font-size:13px;color:#736a61;line-height:1.6">Prices change fast in a sale, so check the brand's shop before you buy.</p>
</td></tr></table>
<p style="max-width:520px;margin:16px auto 0;font-size:12px;color:#a59d93;line-height:1.6">You asked us to tell you when {e(name)} has a sale.
<a href="{e(manage)}" style="color:#736a61">Manage your alerts</a> · <a href="{e(stop)}" style="color:#736a61">Stop alerts for {e(name)}</a></p>
</td></tr></table></body></html>"""
    return subject, text, body

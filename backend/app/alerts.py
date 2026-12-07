"""Watches prices and tells people when their alerts are reached."""

from __future__ import annotations

import asyncio
import logging
import smtplib
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from typing import Any

from starlette.concurrency import run_in_threadpool

from . import db, psx, service
from .config import settings

log = logging.getLogger(__name__)

EVERY_SECONDS = 300
RETRY_EMAIL_FOR = timedelta(hours=24)


def check(prices: dict[str, float | None]) -> int:
    """Mark every alert whose price has been reached. Each goes off once."""
    hit = 0
    for a in db.execute("SELECT id, symbol, direction, target FROM alerts WHERE triggered_at IS NULL"):
        price = prices.get(a["symbol"])
        if not price or not (price >= a["target"] if a["direction"] == "above" else price <= a["target"]):
            continue
        hit += len(db.execute("UPDATE alerts SET triggered_at = ?, triggered_price = ? WHERE id = ? AND triggered_at IS NULL RETURNING id", (db.now_iso(), price, a["id"])))
    return hit


def message(a: dict[str, Any]) -> EmailMessage:
    verb = "risen to" if a["direction"] == "above" else "fallen to"
    m = EmailMessage()
    m["Subject"] = f"{a['symbol']} has {verb} Rs {a['triggered_price']:,.2f}"
    m["From"], m["To"] = settings.smtp_user, a["email"]
    m.set_content(
        f"{a['symbol']} has {verb} Rs {a['triggered_price']:,.2f}. Your alert was set for Rs {a['target']:,.2f}.\n\n"
        f"See the company: {settings.site_url}/stock/{a['symbol']}\n"
        f"Change your alerts or stop these emails: {settings.site_url}/watchlist\n\n"
        "Prices may be delayed. This is information, not investment advice.\n"
    )
    return m


def send_emails() -> None:
    """Email alerts that have gone off. Failures are tried again for a day."""
    if not settings.email_ready:
        return
    since = (datetime.now(timezone.utc) - RETRY_EMAIL_FOR).isoformat(timespec="seconds")
    due = db.execute(
        "SELECT a.*, u.email FROM alerts a JOIN users u ON u.id = a.user_id WHERE a.emailed = 0 AND u.email_alerts = 1 AND a.triggered_at > ?", (since,))
    if not due:
        return
    with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=20) as server:
        server.starttls()
        server.login(settings.smtp_user, settings.smtp_password)
        for a in due:
            try:
                server.send_message(message(dict(a)))
            except smtplib.SMTPRecipientsRefused as exc:
                log.warning("alert email refused: %s", exc)
            db.execute("UPDATE alerts SET emailed = 1 WHERE id = ?", (a["id"],))


async def watch_prices() -> None:
    while True:
        try:
            # Nobody waiting: don't bother PSX.
            if db.execute("SELECT 1 FROM alerts WHERE triggered_at IS NULL LIMIT 1"):
                check({r.symbol: r.price for r in await psx.get_index(service.GROUPS["all"])})
            await run_in_threadpool(send_emails)
        except Exception as exc:
            log.warning("alert check failed: %s", exc)
        await asyncio.sleep(EVERY_SECONDS)

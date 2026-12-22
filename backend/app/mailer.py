"""Sends what's waiting in the outbox. With no SMTP server set, writes each email to the log instead."""

from __future__ import annotations

import asyncio
import logging
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import make_msgid

from . import db, push
from .config import settings

log = logging.getLogger(__name__)
SEND_EVERY_SECONDS = 60
MAX_TRIES = 5
KEEP_SENT_DAYS = 30  # copies of sent emails are deleted after this: we don't need them


def _send(to: str, subject: str, text: str, body: str, stop_url: str | None) -> None:
    msg = EmailMessage()
    msg["From"], msg["To"], msg["Subject"] = settings.mail_from, to, subject
    msg["Message-ID"] = make_msgid(domain=settings.mail_from.rsplit("@", 1)[-1].strip(">"))
    if stop_url:  # lets mail apps show their own "unsubscribe" button
        msg["List-Unsubscribe"] = f"<{stop_url}>"
    msg.set_content(text)
    msg.add_alternative(body, subtype="html")
    context = ssl.create_default_context()
    if settings.smtp_port == 465:
        server = smtplib.SMTP_SSL(settings.smtp_host, settings.smtp_port, context=context, timeout=30)
    else:
        server = smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=30)
        server.starttls(context=context)
    with server:
        if settings.smtp_user:
            server.login(settings.smtp_user, settings.smtp_password)
        server.send_message(msg)


def deliver_pending() -> int:
    """Send every email still waiting, and forget old ones. Returns how many went."""
    db.execute("DELETE FROM outbox WHERE created_at < datetime('now', ?)", (f"-{KEEP_SENT_DAYS} days",))
    sent = 0
    for m in db.execute("SELECT * FROM outbox WHERE sent_at IS NULL AND tries < ? ORDER BY id", (MAX_TRIES,)):
        try:
            if settings.smtp_host:
                _send(m["to_addr"], m["subject"], m["text"], m["html"], m["stop_url"])
            else:
                log.info("EMAIL (no SMTP set, not sent) to %s: %s\n%s", m["to_addr"], m["subject"], m["text"])
        except Exception as exc:  # the server is down or refused: try again next round
            log.warning("email to %s failed: %s", m["to_addr"], exc)
            db.execute("UPDATE outbox SET tries = tries + 1, error = ? WHERE id = ?", (f"{type(exc).__name__}: {exc}"[:300], m["id"]))
            continue
        db.execute("UPDATE outbox SET sent_at = ?, tries = tries + 1, error = NULL WHERE id = ?", (db.now_iso(), m["id"]))
        sent += 1
    return sent


async def keep_sending() -> None:
    while True:
        try:
            await asyncio.to_thread(deliver_pending)
        except Exception:
            log.exception("sending alerts failed")
        try:
            await asyncio.to_thread(push.deliver_pending)
        except Exception:
            log.exception("sending notifications failed")
        await asyncio.sleep(SEND_EVERY_SECONDS)

"""Push notifications: a signed-in person says yes on a device, and their alerts arrive there as well as by email.

The browser gives us a push address for the device (the subscription); we keep it with their account. Like
emails, notifications wait in a table (push_outbox) and go out every minute (mailer.keep_sending), so a
failed send is tried again. A device whose address the push service says is gone is forgotten."""

from __future__ import annotations

import json
import logging
from typing import Any
from urllib.parse import urlsplit

from . import db
from .config import settings

log = logging.getLogger(__name__)
MAX_TRIES = 5
KEEP_SENT_DAYS = 7
TTL = 24 * 3600  # a phone that's off for a day still gets it when it comes back, not after

# Only the browsers' own push services: a made-up address can't make us send requests anywhere else.
_PUSH_HOSTS = ("fcm.googleapis.com", ".push.apple.com", ".notify.windows.com", ".push.services.mozilla.com", "updates.push.services.mozilla.com")


class BadSubscription(ValueError):
    pass


def enabled() -> bool:
    return bool(settings.vapid_public_key and settings.vapid_private_key)


def _allowed(endpoint: str) -> bool:
    parts = urlsplit(endpoint)
    host = parts.hostname or ""
    return parts.scheme == "https" and any(host == h.lstrip(".") or host.endswith(h) for h in _PUSH_HOSTS)


def subscribe(user_id: int, endpoint: str, p256dh: str, auth: str) -> None:
    """Keep this device's push address with the person's account. The same device again just moves to them."""
    if not _allowed(endpoint) or len(endpoint) > 1000 or not (0 < len(p256dh) <= 200 and 0 < len(auth) <= 100):
        raise BadSubscription("That isn't a push subscription we can use")
    db.execute(
        "INSERT INTO push_subs (user_id, endpoint, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?) "
        "ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth",
        (user_id, endpoint, p256dh, auth, db.now_iso()),
    )


def unsubscribe(endpoint: str, user_id: int | None = None) -> None:
    if user_id is None:
        db.execute("DELETE FROM push_subs WHERE endpoint = ?", (endpoint,))
    else:
        db.execute("DELETE FROM push_subs WHERE endpoint = ? AND user_id = ?", (endpoint, user_id))


def devices(user_id: int) -> int:
    return db.execute("SELECT COUNT(*) FROM push_subs WHERE user_id = ?", (user_id,))[0][0]


def queue(user_id: int, title: str, body: str, url: str, image: str | None = None, tag: str | None = None) -> int:
    """A notification to every device the person said yes on. Returns how many were queued."""
    payload = json.dumps({"title": title, "body": body, "url": url, "image": image, "tag": tag})
    subs = db.execute("SELECT id FROM push_subs WHERE user_id = ?", (user_id,))
    now = db.now_iso()
    for s in subs:
        db.execute("INSERT INTO push_outbox (sub_id, payload, created_at) VALUES (?, ?, ?)", (s["id"], payload, now))
    return len(subs)


def _send(sub: dict[str, Any], payload: str) -> None:
    from pywebpush import webpush  # imported here: it's slow to load, and only the sender needs it

    webpush(
        subscription_info={"endpoint": sub["endpoint"], "keys": {"p256dh": sub["p256dh"], "auth": sub["auth"]}},
        data=payload, vapid_private_key=settings.vapid_private_key, vapid_claims={"sub": settings.vapid_subject},
        ttl=TTL, timeout=15,
    )


def deliver_pending() -> int:
    """Send every notification still waiting, and forget old ones. Returns how many went."""
    db.execute("DELETE FROM push_outbox WHERE created_at < datetime('now', ?)", (f"-{KEEP_SENT_DAYS} days",))
    if not enabled():
        return 0
    from pywebpush import WebPushException

    sent = 0
    rows = db.execute(
        "SELECT o.id, o.payload, s.id sub_id, s.endpoint, s.p256dh, s.auth FROM push_outbox o JOIN push_subs s ON s.id = o.sub_id "
        "WHERE o.sent_at IS NULL AND o.tries < ? ORDER BY o.id", (MAX_TRIES,))
    for m in rows:
        try:
            _send(dict(m), m["payload"])
        except WebPushException as exc:
            status = getattr(exc.response, "status_code", None)
            if status in (404, 410):  # the person turned notifications off, or the browser dropped the address
                db.execute("DELETE FROM push_subs WHERE id = ?", (m["sub_id"],))
                continue
            log.warning("push to device %s failed: %s", m["sub_id"], exc)
            db.execute("UPDATE push_outbox SET tries = tries + 1, error = ? WHERE id = ?", (str(exc)[:300], m["id"]))
            continue
        except Exception as exc:  # the push service is down or slow: try again next round
            log.warning("push to device %s failed: %s", m["sub_id"], exc)
            db.execute("UPDATE push_outbox SET tries = tries + 1, error = ? WHERE id = ?", (f"{type(exc).__name__}: {exc}"[:300], m["id"]))
            continue
        now = db.now_iso()
        db.execute("UPDATE push_outbox SET sent_at = ?, tries = tries + 1, error = NULL WHERE id = ?", (now, m["id"]))
        db.execute("UPDATE push_subs SET last_sent = ? WHERE id = ?", (now, m["sub_id"]))
        sent += 1
    return sent

"""The admin page: its own login, brand suggestions, a check of whether a suggested shop runs on Shopify,
and visit statistics.

The login is a username and password set in .env (SALES_ADMIN_USERNAME, SALES_ADMIN_PASSWORD_HASH), separate
from the site's Google sign-in. The password is kept only as a scrypt hash; signing in starts a session whose
token goes in an HttpOnly cookie, with only its SHA-256 hash in the database."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import re
import secrets
import threading
import time
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx

from . import db, suggestions
from .config import settings

# scrypt's cost: about 50 ms and 16 MB a check, slow enough to make guessing a stolen hash expensive.
_N, _R, _P = 2**14, 8, 1

# Wrong passwords: after MAX_FAILURES in FAILURE_WINDOW seconds, from anyone, the login waits until the
# window has passed. One person behind a proxy can't be told apart by address, so it counts them all.
MAX_FAILURES = 10
FAILURE_WINDOW = 15 * 60
_failures: list[float] = []
_failures_lock = threading.Lock()


class LockedOut(Exception):
    """Too many wrong passwords lately: try again later."""


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=_N, r=_R, p=_P)
    b64 = lambda b: base64.b64encode(b).decode()  # noqa: E731
    return f"scrypt:{_N}:{_R}:{_P}:{b64(salt)}:{b64(digest)}"


def _password_ok(password: str, stored: str) -> bool:
    try:
        kind, n, r, p, salt, digest = stored.split(":")
        if kind != "scrypt":
            return False
        found = hashlib.scrypt(password.encode(), salt=base64.b64decode(salt), n=int(n), r=int(r), p=int(p))
        return hmac.compare_digest(found, base64.b64decode(digest))
    except ValueError:
        return False


def configured() -> bool:
    return bool(settings.admin_username and settings.admin_password_hash)


def log_in(username: str, password: str) -> tuple[str, int] | None:
    """A new admin session's token and how many seconds it lasts, or None for a wrong username or password."""
    now = time.time()
    with _failures_lock:
        _failures[:] = [t for t in _failures if now - t < FAILURE_WINDOW]
        if len(_failures) >= MAX_FAILURES:
            raise LockedOut()
    # Check both, always: how long it takes says nothing about which was wrong.
    name_ok = hmac.compare_digest(username.encode(), settings.admin_username.encode())
    password_ok = _password_ok(password, settings.admin_password_hash)
    if not (configured() and name_ok and password_ok):
        with _failures_lock:
            _failures.append(now)
        return None
    token = secrets.token_urlsafe(32)
    seconds = settings.admin_session_hours * 3600
    expires = datetime.now(timezone.utc) + timedelta(seconds=seconds)
    db.execute("INSERT INTO admin_sessions (token_hash, expires_at) VALUES (?, ?)", (_hash(token), expires.isoformat(timespec="seconds")))
    db.execute("DELETE FROM admin_sessions WHERE expires_at < ?", (db.now_iso(),))
    return token, seconds


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def session_ok(token: str | None) -> bool:
    if not token or not configured():
        return False
    return bool(db.execute("SELECT 1 FROM admin_sessions WHERE token_hash = ? AND expires_at > ?", (_hash(token), db.now_iso())))


def log_out(token: str) -> None:
    db.execute("DELETE FROM admin_sessions WHERE token_hash = ?", (_hash(token),))


def counts() -> dict[str, int]:
    one = lambda sql: db.execute(sql)[0][0]  # noqa: E731
    return {
        "users": one("SELECT COUNT(*) FROM users"),
        "alerts": one("SELECT COUNT(*) FROM alerts"),
        "emails_sent": one("SELECT COUNT(*) FROM outbox WHERE sent_at IS NOT NULL"),
        "emails_waiting": one("SELECT COUNT(*) FROM outbox WHERE sent_at IS NULL"),
    }


def slug_for(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


async def check_shop(key: str) -> dict[str, Any]:
    """Can we read this suggested shop's prices? Shopify shops list their products at /products.json.
    Only sites on the suggestion list are checked, so this can't be pointed at any address."""
    row = next((r for r in suggestions.pending() if r["key"] == key), None)
    if row is None:
        return {"ok": False, "reason": "That suggestion isn't on the list any more."}
    host = key.split("/", 1)[0]
    if "/" in key:
        return {"ok": False, "reason": "This is a social media page, not a shop: find the brand's own website first."}
    headers = {"User-Agent": settings.user_agent, "Accept": "application/json"}
    try:
        async with httpx.AsyncClient(timeout=15, headers=headers, follow_redirects=True) as client:
            res = await client.get(f"https://{host}/products.json", params={"limit": 3})
    except httpx.HTTPError as exc:
        return {"ok": False, "reason": f"Couldn't reach the shop: {type(exc).__name__}"}
    final = res.url.host or host
    try:
        found = res.json().get("products") if res.status_code == 200 else None
    except ValueError:
        found = None
    if not isinstance(found, list):
        return {"ok": False, "reason": f"Not a Shopify shop we can read (answered {res.status_code}). List it as \"elsewhere\" instead."}
    if not found:
        return {"ok": False, "reason": "A Shopify shop, but it lists no products."}
    prices = [v.get("price") for p in found for v in (p.get("variants") or [])[:1]]
    name = row["name"]
    return {
        "ok": True, "domain": final, "sample": [p.get("title") for p in found], "prices": prices,
        # To follow it, paste this into BRANDS in backend/app/brands.py, set who it dresses, and redeploy.
        "line": f"Brand({json.dumps(slug_for(name))}, {json.dumps(name)}, {json.dumps(final)}, (W,)),",
    }

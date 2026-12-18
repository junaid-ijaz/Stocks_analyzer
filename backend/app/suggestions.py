"""Brands people ask us to add. We keep the name and website they type, and how often a shop is asked
for, nothing about who asked. Someone checks them by hand: scripts/suggestions.py lists them."""

from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone
from urllib.parse import urlsplit

from . import db
from .brands import BRANDS, ELSEWHERE

MAX_PER_HOUR = 60  # new shops a hour, from everyone: enough for people, a wall for a script

# Sites where the address alone isn't the shop: the whole link is, like instagram.com/somebrand.
_SHARED_HOSTS = {"instagram.com", "facebook.com", "fb.com", "tiktok.com", "daraz.pk", "linktr.ee", "wa.me"}
_HOST = re.compile(r"^(?=.{4,253}$)([a-z0-9-]+\.)+[a-z]{2,}$")


class Unclear(ValueError):
    """The name or address doesn't look right: the message says what to fix."""


class TooMany(Exception):
    pass


def _host(domain: str) -> str:
    return domain.lower().removeprefix("www.")


# Every shop we already follow or link to, by its address without "www." and without a "pk." in front.
_KNOWN = {_host(b.domain).removeprefix("pk."): ("brand", b.slug, b.name) for b in BRANDS}
_KNOWN |= {_host(e.domain).removeprefix("pk."): ("elsewhere", e.slug, e.name) for e in ELSEWHERE}


def clean_url(raw: str) -> tuple[str, str]:
    """The address as a link and the key it's counted under: "Ivarclothing.com/" is https://ivarclothing.com."""
    raw = raw.strip()
    if not raw:
        raise Unclear("Please add the brand's website or Instagram page.")
    if len(raw) > 300:
        raise Unclear("That address is too long.")
    if not re.match(r"^https?://", raw, re.I):
        raw = "https://" + raw
    parts = urlsplit(raw)
    host = _host(parts.hostname or "")
    if not _HOST.match(host):
        raise Unclear("That doesn't look like a website address, like brandname.com.")
    path = parts.path.rstrip("/")
    if host in _SHARED_HOSTS:
        if not path:
            raise Unclear("Please give the brand's own page, like instagram.com/brandname.")
        return f"https://{host}{path}", f"{host}{path.lower()}"
    return f"https://{parts.hostname.lower()}", host


def suggest(name: str, url: str) -> dict:
    """Save a suggestion. Tells you when we already have the brand, so the person can go straight to it."""
    name = re.sub(r"\s+", " ", name).strip()
    if not name:
        raise Unclear("Please add the brand's name.")
    if len(name) > 80:
        raise Unclear("That name is too long.")
    link, key = clean_url(url)
    known = _KNOWN.get(key.removeprefix("pk."))
    if known:
        return {"status": "listed", "slug": known[1], "name": known[2]}
    now = db.now_iso()
    if db.execute("SELECT 1 FROM brand_suggestions WHERE key = ?", (key,)):
        db.execute("UPDATE brand_suggestions SET count = count + 1, last_at = ? WHERE key = ?", (now, key))
        return {"status": "added"}
    hour_ago = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat(timespec="seconds")
    if db.execute("SELECT COUNT(*) AS n FROM brand_suggestions WHERE first_at > ?", (hour_ago,))[0]["n"] >= MAX_PER_HOUR:
        raise TooMany()
    db.execute("INSERT INTO brand_suggestions (name, url, key, first_at, last_at) VALUES (?, ?, ?, ?, ?)",
               (name, link, key, now, now))
    return {"status": "added"}


def pending() -> list[dict]:
    return [dict(r) for r in db.execute("SELECT * FROM brand_suggestions ORDER BY count DESC, first_at")]


def done(key_or_id: str) -> bool:
    """Take one off the list, once it's been added or turned down."""
    col = "id" if key_or_id.isdigit() else "key"
    before = len(pending())
    db.execute(f"DELETE FROM brand_suggestions WHERE {col} = ?", (key_or_id,))
    return len(pending()) < before

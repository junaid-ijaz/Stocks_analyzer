"""Brands people ask us to add. We keep the name and website they type, and how often a shop is asked
for, nothing about who asked. They're kept in a plain CSV file on the server (settings.suggestions_path,
data/brand_suggestions.csv) to open in a spreadsheet and check by hand: delete a row once it's dealt with,
or use scripts/suggestions.py."""

from __future__ import annotations

import csv
import os
import re
import threading
from datetime import datetime, timedelta, timezone
from urllib.parse import urlsplit

from . import db
from .brands import BRANDS, ELSEWHERE
from .config import settings

COLUMNS = ("name", "website", "times_asked", "first_asked", "last_asked")
_lock = threading.Lock()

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


def _key(row: dict) -> str:
    try:
        return clean_url(row["website"])[1]
    except Unclear:
        return row["website"]


def _read() -> list[dict]:
    """Every row of the file; one edited by hand with blank or odd lines still reads."""
    try:
        with settings.suggestions_path.open(newline="", encoding="utf-8") as f:
            return [r for r in csv.DictReader(f) if (r.get("website") or "").strip()]
    except FileNotFoundError:
        return []


def _write(rows: list[dict]) -> None:
    """Write the whole file at once, through a temporary copy: a crash never leaves half a file."""
    path = settings.suggestions_path
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(".tmp")
    with temp.open("w", newline="", encoding="utf-8") as f:
        out = csv.DictWriter(f, COLUMNS, extrasaction="ignore")
        out.writeheader()
        out.writerows(rows)
    os.replace(temp, path)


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
    with _lock:
        rows = _read()
        for row in rows:
            if _key(row) == key:
                row["times_asked"] = int(row.get("times_asked") or 1) + 1
                row["last_asked"] = now
                _write(rows)
                return {"status": "added"}
        hour_ago = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat(timespec="seconds")
        if sum((r.get("first_asked") or "") > hour_ago for r in rows) >= MAX_PER_HOUR:
            raise TooMany()
        rows.append({"name": name, "website": link, "times_asked": 1, "first_asked": now, "last_asked": now})
        _write(rows)
    return {"status": "added"}


def pending() -> list[dict]:
    """The suggestions, most asked for first, each with its number in the file (1 is the first row)."""
    rows = [{**r, "id": i, "key": _key(r), "times_asked": int(r.get("times_asked") or 1)} for i, r in enumerate(_read(), 1)]
    return sorted(rows, key=lambda r: (-r["times_asked"], r.get("first_asked") or ""))


def done(key_or_id: str) -> bool:
    """Take one off the list, once it's been added or turned down: by its row number or its website."""
    with _lock:
        rows = _read()
        keep = [r for i, r in enumerate(rows, 1) if not (str(i) == key_or_id or _key(r) == clean_key(key_or_id))]
        if len(keep) == len(rows):
            return False
        _write(keep)
        return True


def clean_key(raw: str) -> str:
    try:
        return clean_url(raw)[1]
    except Unclear:
        return raw

"""Business headlines from Pakistani newspapers' public RSS feeds, plus PSX company announcements.

We keep the headline, the paper's name and the link, and send readers there for the story.
"""

from __future__ import annotations

import asyncio
import logging
import re
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from html import unescape
from typing import Any
from urllib.parse import urlsplit

import httpx
from lxml import etree

from . import db
from .analysis.common import PKT
from .analysis.market_news import classify, company_finder, sector_group
from .analysis.news import rule_analysis
from .config import settings
from .parser import Announcement

log = logging.getLogger(__name__)

FEEDS = [
    ("Business Recorder", "https://www.brecorder.com/feeds/business-finance"),
    ("Business Recorder", "https://www.brecorder.com/feeds/markets"),
    ("Dawn", "https://www.dawn.com/feeds/business"),
    ("Express Tribune", "https://tribune.com.pk/feed/business"),
    ("ProPakistani", "https://propakistani.pk/category/business/feed/"),
    ("ARY News", "https://arynews.tv/category/business/feed/"),
]
CHECK_EVERY = timedelta(minutes=15)
SHOW_DAYS, KEEP_DAYS = 7, 30
MAX_FEED_BYTES = 5 * 1024 * 1024

state: dict[str, Any] = {"checked_at": None, "failed": []}


def parse_date(text: str | None, now: datetime) -> datetime:
    """When it was published; papers use two formats. Missing or future dates count as now."""
    when = None
    text = (text or "").strip()
    for parse in (parsedate_to_datetime, datetime.fromisoformat):
        try:
            when = parse(text)
            break
        except (ValueError, TypeError):
            continue
    if when is None:
        return now
    if when.tzinfo is None:
        when = when.replace(tzinfo=PKT)
    return min(when.astimezone(timezone.utc), now)


def parse_feed(body: bytes, feed_url: str, now: datetime) -> list[dict[str, str]]:
    # Feeds come from outside: no entities, no network, and links only to the paper itself.
    root = etree.fromstring(body, etree.XMLParser(resolve_entities=False, no_network=True, load_dtd=False, recover=True))
    if root is None:
        return []
    site = urlsplit(feed_url).hostname.removeprefix("www.")
    out = []
    for item in root.iter("item"):
        title = re.sub(r"\s+", " ", unescape(item.findtext("title") or "").replace("\xad", "")).strip()
        link = urlsplit((item.findtext("link") or "").strip())
        host = (link.hostname or "").removeprefix("www.")
        if not title or link.scheme not in ("http", "https") or not (host == site or host.endswith("." + site)):
            continue
        out.append({"title": title[:300], "url": link._replace(query="", fragment="").geturl(), "published": parse_date(item.findtext("pubDate"), now).isoformat(timespec="seconds")})
    return out


async def check_feeds() -> None:
    now = datetime.now(timezone.utc)
    failed = []
    async with httpx.AsyncClient(timeout=20, follow_redirects=True, headers={"User-Agent": settings.user_agent}) as client:
        for source, url in FEEDS:
            try:
                resp = await client.get(url)
                resp.raise_for_status()
                if len(resp.content) > MAX_FEED_BYTES:
                    raise ValueError("feed too large")
                for item in parse_feed(resp.content, url, now):
                    # The first sighting keeps its date, but papers do correct headlines.
                    db.execute(
                        "INSERT INTO headlines (url, source, title, published) VALUES (?, ?, ?, ?) ON CONFLICT (url) DO UPDATE SET title = excluded.title",
                        (item["url"], source, item["title"], item["published"]),
                    )
            except Exception as exc:  # one paper being down shouldn't stop the others
                failed.append(source)
                log.warning("news feed %s failed: %r", url, exc)
            await asyncio.sleep(1)
    db.execute("DELETE FROM headlines WHERE published < ?", ((now - timedelta(days=KEEP_DAYS)).isoformat(timespec="seconds"),))
    state["failed"] = sorted(set(failed))
    if len(failed) < len(FEEDS):
        state["checked_at"] = db.now_iso()


async def watch_news() -> None:
    while True:
        try:
            await check_feeds()
        except Exception:
            log.exception("news check failed")
        await asyncio.sleep(CHECK_EVERY.total_seconds())


_SMALL = set("a an and as at by for from in of on over the to with after amid pakistan pakistans psx rs says per".split())


def _words(title: str) -> set[str]:
    return {w.rstrip("s") for w in re.findall(r"[a-z0-9]+", title.lower().replace("’", "").replace("'", "")) if w not in _SMALL}


def same_story(a: dict[str, Any], b: dict[str, Any]) -> bool:
    ta, tb = datetime.fromisoformat(a["published"]), datetime.fromisoformat(b["published"])
    if abs(ta - tb) > timedelta(hours=36) or a["effect"] != b["effect"]:
        return False
    # Every paper reports the day's market move, oil price and so on in its own words.
    if a["topic"] == b["topic"] and a["topic"] not in ("general", "sector", "company", "attack") and ta.astimezone(PKT).date() == tb.astimezone(PKT).date():
        return True
    wa, wb = _words(a["title"]), _words(b["title"])
    return len(wa & wb) / max(1, len(wa | wb)) >= 0.5


def merge_stories(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """One entry per story, newest first; other papers' versions are listed under it."""
    out: list[dict[str, Any]] = []
    for item in sorted(items, key=lambda i: i["published"], reverse=True):
        first = next((o for o in out if item["kind"] == o["kind"] == "news" and same_story(o, item)), None)
        if first is None:
            out.append({**item, "sectors": list(item["sectors"]), "also": []})
            continue
        first["sectors"] += [s for s in item["sectors"] if s["name"] not in {f["name"] for f in first["sectors"]}]
        if item["source"] != first["source"] and all(item["source"] != a["source"] for a in first["also"]):
            first["also"].append({"source": item["source"], "url": item["url"]})
    return out


# Paperwork that follows earlier news, or says nothing yet.
PAPERWORK = re.compile(
    r"other than|reschedul|credit|unclaimed|no objection|\bNOC\b|certificate|subscri|closure|correction|notice of|notice to|transmission|"
    r"resignation of (?:a |the )?(?:independent |non-executive )?director|period", re.I)


def announcement_item(snap: dict[str, Any], a: dict[str, Any], since: datetime) -> dict[str, Any] | None:
    """A company announcement, if it is recent and not routine."""
    try:
        when = datetime.strptime(a["date"], "%b %d, %Y").replace(tzinfo=PKT)
    except (ValueError, KeyError):
        return None
    if when < since or not a.get("url") or (PAPERWORK.search(a["title"]) and "results for" not in a["title"].lower()) or re.search("correction|other than|transmission", a["title"], re.I):
        return None
    found = rule_analysis(Announcement(**a), None)
    if found["impact"] == "low":
        return None
    group = sector_group(snap.get("sector"))
    return {
        "kind": "company", "title": a["title"], "url": a["url"], "source": "PSX announcement",
        "published": when.astimezone(timezone.utc).isoformat(timespec="seconds"), "date_only": True,
        "effect": found["sentiment"], "scope": "company", "why": found["summary"], "topic": "announcement",
        "sectors": [{"name": group, "effect": found["sentiment"], "company_only": True}] if group else [],
        "companies": [{"symbol": snap["symbol"], "name": snap.get("name") or snap["symbol"]}],
    }


def latest() -> dict[str, Any]:
    since = datetime.now(timezone.utc) - timedelta(days=SHOW_DAYS)
    snapshots = db.all_snapshots()
    listed = [{"symbol": s, "name": d.get("name") or s, "sector": d.get("sector")} for s, d in snapshots.items()]
    find = company_finder(listed)
    items: list[dict[str, Any]] = []
    for r in db.execute("SELECT url, source, title, published FROM headlines WHERE published >= ?", (since.isoformat(timespec="seconds"),)):
        named = find(r["title"])
        found = classify(r["title"], named)
        if not found:
            continue
        if found["scope"] == "company":
            groups = dict.fromkeys(filter(None, (sector_group(c["sector"]) for c in named)))
            found["sectors"] = [{"name": g, "effect": found["effect"], "company_only": True} for g in groups]
        items.append({"kind": "news", **dict(r), "date_only": False, **found})
    items = merge_stories(items)
    seen = set()
    for snap in snapshots.values() if settings.market_data else ():  # PSX announcements are PSX data
        for a in snap.get("announcements", []):
            key = (snap.get("name"), a.get("date"), a.get("title"))
            if key not in seen and (item := announcement_item(snap, a, since)):
                seen.add(key)
                items.append({**item, "also": []})
    items.sort(key=lambda i: i["published"], reverse=True)
    return {"items": items, "checked_at": state["checked_at"], "failed": state["failed"], "days": SHOW_DAYS, "sources": list(dict.fromkeys(s for s, _ in FEEDS))}

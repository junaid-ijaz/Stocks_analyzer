"""Our own count of visits, for the admin page: which pages people open, in what order, and where they came from.

The browser sends one row per page it shows (components/Track.tsx), only where the visitor's cookie choice
allows analytics, the same as Google Analytics. A row holds random ids for the browser and the visit, never a
name, email or IP address. Rows older than KEEP_DAYS are deleted."""

from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone
from typing import Any
from urllib.parse import urlsplit

from . import db

KEEP_DAYS = 90
_ID = re.compile(r"^[A-Za-z0-9_-]{8,64}$")
_BOT = re.compile(r"bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|curl|python|wget", re.I)
_MOBILE = re.compile(r"mobile|android|iphone|ipod|windows phone", re.I)
_TABLET = re.compile(r"ipad|tablet", re.I)



class Ignored(ValueError):
    """Not a page view we keep: a bot, our own admin pages, or a malformed request."""


def device_of(user_agent: str) -> str:
    return "tablet" if _TABLET.search(user_agent) else "mobile" if _MOBILE.search(user_agent) else "desktop"


def _referrer(raw: str | None, own_host: str | None) -> str | None:
    host = (urlsplit(raw).hostname or "").removeprefix("www.") if raw else ""
    return host if host and host != own_host else None


# What the browser can tell us about the installed app and notifications. install_prompt: we offered to install
# (Android's own prompt, or our iPhone steps); installed: the browser says it was installed; push_on / push_off /
# push_denied: what they chose for notifications on that device.
EVENTS = ("install_prompt", "installed", "push_on", "push_off", "push_denied")


def event(visitor: str, kind: str, user_agent: str) -> None:
    if not _ID.match(visitor) or kind not in EVENTS:
        raise Ignored("malformed")
    if not user_agent or _BOT.search(user_agent):
        raise Ignored("bot")
    db.execute("INSERT INTO app_events (at, visitor, kind) VALUES (?, ?, ?)", (db.now_iso(), visitor, kind))


def record(visitor: str, session: str, path: str, title: str | None, referrer: str | None, user_agent: str,
           own_host: str | None = None, standalone: bool = False) -> None:
    if not (_ID.match(visitor) and _ID.match(session)) or not path.startswith("/") or len(path) > 500:
        raise Ignored("malformed")
    if not user_agent or _BOT.search(user_agent):
        raise Ignored("bot")
    parts = urlsplit(path)
    if parts.path.startswith(("/admin", "/api")):
        raise Ignored("our own pages")
    query = "&".join(q for q in parts.query.split("&") if q and not q.startswith("token="))
    source = next((q[11:] for q in query.split("&") if q.startswith("utm_source=")), None)
    db.execute(
        "INSERT INTO visits (visitor, session, at, path, title, referrer, source, device, standalone) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (visitor, session, db.now_iso(), parts.path + (f"?{query}" if query else ""), (title or "")[:200] or None,
         _referrer(referrer, own_host), (source or "")[:60] or None, device_of(user_agent), int(standalone)),
    )


def tidy() -> None:
    cutoff = (datetime.now(timezone.utc) - timedelta(days=KEEP_DAYS)).isoformat(timespec="seconds")
    db.execute("DELETE FROM visits WHERE at < ?", (cutoff,))
    db.execute("DELETE FROM app_events WHERE at < ?", (cutoff,))


def _since(days: int) -> str:
    return (datetime.now(timezone.utc) - timedelta(days=days)).isoformat(timespec="seconds")


def overview(days: int) -> dict[str, Any]:
    """Totals, a count for each day, and the top pages, sources and devices over the last `days` days."""
    since = _since(days)
    one = lambda sql, *p: db.execute(sql, (since, *p))[0][0]  # noqa: E731
    totals = {
        "visitors": one("SELECT COUNT(DISTINCT visitor) FROM visits WHERE at >= ?"),
        "sessions": one("SELECT COUNT(DISTINCT session) FROM visits WHERE at >= ?"),
        "page_views": one("SELECT COUNT(*) FROM visits WHERE at >= ?"),
        # Visitors whose first page ever was before this period: people coming back.
        "returning": one("SELECT COUNT(*) FROM (SELECT visitor FROM visits GROUP BY visitor HAVING MAX(at) >= ? AND MIN(at) < ?)", since),
        "bounced": one("SELECT COUNT(*) FROM (SELECT session FROM visits WHERE at >= ? GROUP BY session HAVING COUNT(*) = 1)"),
    }
    daily = [dict(r) for r in db.execute(
        "SELECT substr(at, 1, 10) day, COUNT(DISTINCT visitor) visitors, COUNT(*) page_views FROM visits WHERE at >= ? GROUP BY day ORDER BY day", (since,))]

    first_pages = "AND id IN (SELECT MIN(id) FROM visits WHERE at >= ? GROUP BY session)"  # each visit's first page

    def top(column: str, where: str = "", limit: int = 10) -> list[dict[str, Any]]:
        params = (since, since) if "?" in where else (since,)
        rows = db.execute(f"SELECT {column} name, COUNT(DISTINCT visitor) visitors, COUNT(*) views FROM visits WHERE at >= ? {where} "
                          f"GROUP BY name ORDER BY visitors DESC, views DESC LIMIT ?", (*params, limit))
        return [dict(r) for r in rows]

    landing = [dict(r) for r in db.execute(
        f"SELECT path name, COUNT(*) sessions FROM visits WHERE at >= ? {first_pages} GROUP BY name ORDER BY sessions DESC LIMIT 10", (since, since))]
    return {
        "app": app_numbers(since),
        "days": days, "today": db.now_iso()[:10], "totals": totals, "daily": daily,
        "pages": top("path", limit=15),
        "referrers": top("COALESCE(referrer, 'Direct or unknown')", first_pages),
        "sources": top("source", "AND source IS NOT NULL"),
        "devices": top("device"),
        "landing": landing,
    }


def journeys(days: int, limit: int, visitor: str | None = None) -> list[dict[str, Any]]:
    """The latest visits, newest first, each with its pages in order."""
    where, params = ("visitor = ?", (visitor,)) if visitor else ("at >= ?", (_since(days),))
    sessions = db.execute(
        f"SELECT session, visitor, MIN(at) started, MAX(at) ended, COUNT(*) pages FROM visits WHERE {where} "
        "GROUP BY session ORDER BY started DESC LIMIT ?", (*params, limit))
    if not sessions:
        return []
    ids = [s["session"] for s in sessions]
    marks = ",".join("?" * len(ids))
    steps: dict[str, list[dict[str, Any]]] = {}
    for r in db.execute(f"SELECT session, at, path, title, referrer, source, device, standalone FROM visits WHERE session IN ({marks}) ORDER BY at, id", tuple(ids)):
        steps.setdefault(r["session"], []).append(dict(r))
    visitors = {s["visitor"] for s in sessions}
    vmarks = ",".join("?" * len(visitors))
    first_seen = {r["visitor"]: r["first"] for r in db.execute(f"SELECT visitor, MIN(at) first FROM visits WHERE visitor IN ({vmarks}) GROUP BY visitor", tuple(visitors))}
    out = []
    for s in sessions:
        pages = steps.get(s["session"], [])
        first = pages[0] if pages else {}
        out.append({
            "session": s["session"], "visitor": s["visitor"], "started": s["started"], "ended": s["ended"],
            "seconds": int((datetime.fromisoformat(s["ended"]) - datetime.fromisoformat(s["started"])).total_seconds()),
            "returning": first_seen.get(s["visitor"], s["started"]) < s["started"][:10],
            "device": first.get("device"), "app": bool(first.get("standalone")), "referrer": first.get("referrer"), "source": first.get("source"),
            "steps": [{"at": p["at"], "path": p["path"], "title": p["title"]} for p in pages],
        })
    return out


def app_numbers(since: str) -> dict[str, int]:
    """The installed app and notifications since a time, and where they stand now."""
    one = lambda sql, *p: db.execute(sql, p)[0][0]  # noqa: E731
    events = {r["kind"]: r["n"] for r in db.execute("SELECT kind, COUNT(DISTINCT visitor) n FROM app_events WHERE at >= ? GROUP BY kind", (since,))}
    return {
        "install_prompts": events.get("install_prompt", 0),
        "installs": events.get("installed", 0),
        "app_visitors": one("SELECT COUNT(DISTINCT visitor) FROM visits WHERE at >= ? AND standalone = 1", since),
        "push_on": events.get("push_on", 0),
        "push_denied": events.get("push_denied", 0),
        "push_off": events.get("push_off", 0),
        # Where things stand now, not only in the range.
        "push_devices": one("SELECT COUNT(*) FROM push_subs"),
        "push_people": one("SELECT COUNT(DISTINCT user_id) FROM push_subs"),
        "price_alerts": one("SELECT COUNT(*) FROM product_alerts"),
        "price_alert_people": one("SELECT COUNT(DISTINCT user_id) FROM product_alerts"),
        "price_alerts_sent": one("SELECT COUNT(*) FROM product_alerts WHERE sent_at >= ?", since),
    }


def weekly(weeks: int = 8) -> list[dict[str, Any]]:
    """Week by week (Monday to Sunday, UTC), the numbers to watch while trying the app: visitors, how many came
    back from an earlier week, visits from the installed app, installs and notification opt-ins."""
    today = datetime.now(timezone.utc).date()
    monday = today - timedelta(days=today.weekday())
    out = []
    for i in range(weeks - 1, -1, -1):
        start = (monday - timedelta(weeks=i)).isoformat()
        end = (monday - timedelta(weeks=i - 1)).isoformat()
        one = lambda sql, *p: db.execute(sql, (start, end, *p))[0][0]  # noqa: E731
        out.append({
            "week": start,
            "visitors": one("SELECT COUNT(DISTINCT visitor) FROM visits WHERE at >= ? AND at < ?"),
            "returning": one("SELECT COUNT(DISTINCT visitor) FROM visits v WHERE at >= ? AND at < ? "
                             "AND EXISTS (SELECT 1 FROM visits e WHERE e.visitor = v.visitor AND e.at < ?)", start),
            "app_visitors": one("SELECT COUNT(DISTINCT visitor) FROM visits WHERE at >= ? AND at < ? AND standalone = 1"),
            "installs": one("SELECT COUNT(DISTINCT visitor) FROM app_events WHERE at >= ? AND at < ? AND kind = 'installed'"),
            "push_on": one("SELECT COUNT(DISTINCT visitor) FROM app_events WHERE at >= ? AND at < ? AND kind = 'push_on'"),
            "price_alerts": one("SELECT COUNT(*) FROM product_alerts WHERE created_at >= ? AND created_at < ?"),
        })
    return out

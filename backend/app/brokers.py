"""Stock brokers, from PSX's own published lists, to help people choose one.

Sources, all on psx.com.pk (robots.txt allows them):
- the "Find a Brokerage Firm" directory: every TRE certificate holder, with licence, contact
  details and status (active, Trading Only, suspended...);
- the list of brokers that open accounts online (a spreadsheet PSX links to from that page);
- the monthly "Top 10 brokers" rankings: most active accounts, new accounts, investors, value...

Nothing here ranks brokers by our own judgement: we only show PSX's facts, side by side.
"""
from __future__ import annotations

import asyncio
import io
import json
import logging
import re
import zipfile
import xml.etree.ElementTree as ET
from typing import Any

import httpx
from bs4 import BeautifulSoup

from . import db
from .config import settings

log = logging.getLogger(__name__)

BASE = "https://www.psx.com.pk/psx/resources-and-tools"
DIRECTORY_PAGE = f"{BASE}/TREC-Holders"
CITY_LIST = f"{BASE}/member_tracker_city"
ONE_BROKER = f"{BASE}/member_tracker"
TOP10_PAGE = f"{BASE}/investors/top-10-brokers"
CITIES = ["Karachi", "Lahore", "Islamabad", "Rawalpindi", "Peshawar"]

CACHE_KEY = "brokers:v1"
FRESH_MINUTES = 24 * 60
PAUSE = 1.5  # seconds between requests to PSX: a handful a day, spaced out

# PSX's rankings that help someone choosing a broker, in the order shown, with what each means.
RANKINGS = {
    "most active accounts": ("active", "Most active accounts", "Where the most investors are actively trading"),
    "new uins opened": ("new", "Most new accounts", "Where new investors are opening accounts"),
    "no. of investors": ("investors", "Most investors", "The biggest customer base"),
    "traded value": ("value", "Most money traded", "Often large and institutional clients"),
    "traded volume": ("volume", "Most shares traded", "Number of shares bought and sold"),
}

# What PSX's status field means, in plain words. active: open for business; trading_only: your
# shares are kept by a separate clearing firm.
STATUS = {
    "ACTIVE": ("Active", True, False),
    "ACTIVE AS TO WITH PCM": ("Active · Trading Only", True, True),
    "ACTIVE AS TO WITH LIMITED CUSTODY": ("Active · Trading Only", True, True),
    "TRADING TERMINALS SUSPENDED": ("Trading suspended", False, False),
    "TRADING TERMINALS SUSPENDED(UNDER SECP ODER)": ("Trading suspended by SECP order", False, False),
    "SUSPENDED": ("Suspended", False, False),
    "APPLIED FOR SURRENDER": ("Closing down (licence being surrendered)", False, False),
    "UNDER LITIGATION": ("Under litigation", False, False),
    "NON-ACTIVE": ("Not active", False, False),
    "BROKER REGISTRATION WITH SECP EXPIRED (PRE INTEG:)": ("SECP registration expired", False, False),
}

_lock = asyncio.Lock()


def status(raw: str) -> dict[str, Any]:
    key = re.sub(r"\s+", " ", (raw or "").strip().upper())
    label, active, trading_only = STATUS.get(key, (raw.strip().capitalize() or "Status not given", False, False))
    return {"status": label, "active": active, "trading_only": trading_only}


def name_key(name: str) -> str:
    """'Foundation Securities (Private) Limited' and 'FOUNDATION SECURITIES (PVT.) LTD' match."""
    s = name.lower()
    s = re.sub(r"\(fka[^)]*\)", "", s)
    s = re.sub(r"\b(smc[- ]?private|private|pvt|limited|ltd|company|co)\b\.?", " ", s)
    return re.sub(r"[^a-z0-9]+", "", s)


def clean(text: str | None) -> str:
    return re.sub(r"\s+", " ", (text or "").strip()).strip(" ,")


def website(raw: str | None) -> str | None:
    w = clean(raw).lower()
    if not w or "." not in w or " " in w:
        return None
    return w if w.startswith("http") else f"https://{w}"


def directory_row(r: dict[str, Any]) -> dict[str, Any]:
    phones = [clean(p) for p in (r.get("MEM_PHN1"), r.get("MEM_PHN2"), r.get("MEM_MOBILE")) if clean(p)]
    return {
        "code": clean(r.get("MEM_CODE")),
        "name": clean(r.get("MEM_NAME")),
        **status(r.get("RMS_STATUS") or ""),
        "licence": clean(r.get("LICENSE_NO")).replace(" /", "/") or None,
        "city": clean(r.get("MEM_CITY")).title() or None,
        "address": ", ".join(x for x in (clean(r.get("MEM_ADD1")), clean(r.get("MEM_ADD2")), clean(r.get("MEM_ADD3"))) if x) or None,
        "phones": phones,
        "email": clean(r.get("MEM_EMAIL")).lower() or None,
        "website": website(r.get("MEM_WWW") or r.get("COMP_WEB")),
    }


def parse_json_list(body: str) -> list[dict[str, Any]]:
    """PSX answers with a JSON array after a blank line; anything else means no data."""
    try:
        data = json.loads(body.strip())
    except ValueError:
        return []
    return data if isinstance(data, list) else []


def directory_codes(html: str) -> dict[str, str]:
    """Every broker in the directory's dropdown: code -> name."""
    soup = BeautifulSoup(html, "lxml")
    select = soup.find("select", id="trackerMember")
    if select is None:
        return {}
    return {o["value"]: clean(o.get_text()) for o in select.find_all("option") if o.get("value")}


def online_list_link(html: str) -> tuple[str, str | None] | None:
    """The newest 'List of Online Brokers' spreadsheet PSX links to, and the date in its name."""
    links = re.findall(r'href="([^"]*List-of-Online-Brokers-([\d-]+)\.xlsx)"', html)
    if not links:
        return None

    def when(d: str) -> tuple[int, int, int]:
        parts = [int(p) for p in d.split("-") if p.isdigit()]
        if len(parts) != 3:
            return (0, 0, 0)
        day, month, year = parts
        return (year + 2000 if year < 100 else year, month, day)

    url, date = max(links, key=lambda link: when(link[1]))
    y, m, d = when(date)
    return url, (f"{y:04d}-{m:02d}-{d:02d}" if y else None)


def parse_online_xlsx(data: bytes) -> set[str]:
    """Broker codes in PSX's online-account spreadsheet (column 'Code No')."""
    ns = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        names = z.namelist()
        strings = [
            "".join(si.itertext()) for si in ET.fromstring(z.read("xl/sharedStrings.xml")).findall("m:si", ns)
        ] if "xl/sharedStrings.xml" in names else []
        sheet = ET.fromstring(z.read("xl/worksheets/sheet1.xml"))
    rows = []
    for row in sheet.findall(".//m:row", ns):
        values = []
        for c in row.findall("m:c", ns):
            v = c.find("m:v", ns)
            if v is None:
                inline = c.find("m:is", ns)
                values.append("".join(inline.itertext()) if inline is not None else "")
            else:
                values.append(strings[int(v.text)] if c.get("t") == "s" and v.text else (v.text or ""))
        rows.append(values)
    header = next((i for i, r in enumerate(rows) if any("code" in (x or "").lower() for x in r)), None)
    if header is None:
        return set()
    col = next(i for i, x in enumerate(rows[header]) if "code" in (x or "").lower())
    codes = set()
    for r in rows[header + 1:]:
        if col < len(r) and re.fullmatch(r"\d+(\.0)?", (r[col] or "").strip()):
            codes.add(str(int(float(r[col]))).zfill(3))
    return codes


def parse_top10(html: str) -> dict[str, Any]:
    """PSX's monthly rankings: the period and, for each ranking we use, its brokers in order."""
    text = BeautifulSoup(html, "lxml").get_text("\n", strip=True)
    lines = [line.strip() for line in text.split("\n") if line.strip()]
    period = next((line for line in lines if line.lower().startswith("for the period")), None)
    rankings: dict[str, list[tuple[int, str]]] = {}
    current: str | None = None
    i = 0
    while i < len(lines):
        line = lines[i]
        heading = re.match(r"^top (?:10 )?(?:brokers|participants|cities)(?: ranking)?\s*-\s*(.+)$", line, re.I)
        if heading:
            title = heading.group(1).strip().lower()
            current = title if title in RANKINGS and "cities" not in line.lower() else None
            if current:
                rankings.setdefault(current, [])
        elif current:
            entry = re.match(r"^(\d{1,2})\s*-\s*(.*)$", line)
            if entry:
                name = entry.group(2).strip()
                if not name and i + 1 < len(lines):
                    i += 1
                    name = lines[i].strip()
                if name:
                    rankings[current].append((int(entry.group(1)), clean(name)))
            elif not re.match(r"^(rank|name)$", line, re.I):
                current = None  # the section ended
        i += 1
    return {
        "period": period,
        "rankings": {k: sorted(v) for k, v in rankings.items() if v},
    }


def build(directory: list[dict[str, Any]], online: set[str], online_date: str | None, top: dict[str, Any]) -> dict[str, Any]:
    brokers = {b["code"]: {**b, "online": b["code"] in online, "ranks": {}} for b in directory if b["code"]}
    by_name = {name_key(b["name"]): b for b in brokers.values()}
    rankings = []
    for title, (key, label, hint) in RANKINGS.items():
        entries = []
        for rank, name in top["rankings"].get(title, []):
            b = by_name.get(name_key(name))
            if b is not None:
                b["ranks"][key] = rank
            entries.append({"rank": rank, "name": name, "code": b["code"] if b else None})
        if entries:
            rankings.append({"key": key, "title": label, "hint": hint, "entries": entries})
    return {
        "updated_at": db.now_iso(),
        "period": top.get("period"),
        "online_list_date": online_date,
        "rankings": rankings,
        "brokers": sorted(brokers.values(), key=lambda b: b["name"].lower()),
    }


async def _fetch() -> dict[str, Any]:
    headers = {"User-Agent": settings.user_agent}
    ajax = {**headers, "X-Requested-With": "XMLHttpRequest", "Referer": DIRECTORY_PAGE}
    async with httpx.AsyncClient(timeout=30, headers=headers, follow_redirects=True) as client:
        page = (await client.get(DIRECTORY_PAGE)).raise_for_status().text
        codes = directory_codes(page)
        rows: dict[str, dict[str, Any]] = {}
        for city in CITIES:
            await asyncio.sleep(PAUSE)
            res = await client.post(CITY_LIST, data={"tracker": city, "XID": ""}, headers=ajax)
            for r in parse_json_list(res.text):
                row = directory_row(r)
                rows[row["code"]] = row
        # Brokers in other cities: one at a time (only a few).
        for code in [c for c in codes if c not in rows][:40]:
            await asyncio.sleep(PAUSE)
            res = await client.post(ONE_BROKER, data={"tracker": code, "XID": ""}, headers=ajax)
            for r in parse_json_list(res.text):
                row = directory_row(r)
                rows[row["code"]] = row
        if len(rows) < 100:
            raise ValueError(f"only {len(rows)} brokers in the PSX directory")

        online: set[str] = set()
        online_date = None
        link = online_list_link(page)
        if link:
            await asyncio.sleep(PAUSE)
            try:
                online = parse_online_xlsx((await client.get(link[0])).raise_for_status().content)
                online_date = link[1]
            except (httpx.HTTPError, zipfile.BadZipFile, KeyError, ET.ParseError) as exc:
                log.warning("PSX online-broker list unreadable: %s", exc)

        await asyncio.sleep(PAUSE)
        top = parse_top10((await client.get(TOP10_PAGE)).raise_for_status().text)
    return build(list(rows.values()), online, online_date, top)


async def refresh() -> dict[str, Any] | None:
    """Rebuild from PSX and store; None (and the stored copy kept) if PSX can't be read."""
    async with _lock:
        try:
            data = await _fetch()
        except (httpx.HTTPError, ValueError, KeyError) as exc:
            log.warning("PSX broker lists unavailable: %s", exc)
            return None
        db.put_cached_page(CACHE_KEY, json.dumps(data))
        return data


async def brokers() -> dict[str, Any] | None:
    """The stored broker list, however old (keep_fresh renews it); built now only the very first time."""
    stored = db.get_cached_page_any_age(CACHE_KEY)
    if stored:
        return json.loads(stored[0])
    return await refresh()


async def keep_fresh() -> None:
    """Renew the list once a day, in the background, so no visitor waits on PSX."""
    while True:
        if db.get_cached_page(CACHE_KEY, FRESH_MINUTES) is None:
            await refresh()
        await asyncio.sleep(60 * 60)

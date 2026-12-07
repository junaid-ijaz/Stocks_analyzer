"""Shares bought and sold by a company's own directors, executives and big shareholders.

For information only: nothing here feeds into valuations or buying prices.

Companies report these trades to PSX on a standard form, which PSX publishes as
an image. The form's table is cut along its gridlines and each cell is read on
its own: reading whole lines runs neighbouring columns together ("170.01" and
"8470" become "170.018470"). A form with any figure that doesn't make sense is
shown as a link instead. Each form is read once and kept, so history builds up.
"""

from __future__ import annotations

import io
import json
import logging
import re
import threading
from datetime import date, datetime, timedelta
from typing import Any

from starlette.concurrency import run_in_threadpool

from . import db, psx
from .parser import BASE_URL, Announcement, CompanyPage

log = logging.getLogger(__name__)

TITLE = re.compile(r"(disclosure of|change in) interest|\b5\.6\.[14]\b", re.I)
COLUMNS = ("sr", "person", "form", "market", "date", "nature", "shares", "rate", "held", "held_pct")
ROLE = re.compile(r"\s+((?:non-?\s?executive|independent|executive|nominee)\s+director|director|chief executive.*|ceo|executive|substantial shareholder|sponsor)\)?$", re.I)
ACTIONS = {"buy": "Bought", "purchase": "Bought", "sell": "Sold", "sale": "Sold", "right": "Rights shares", "bonus": "Bonus shares", "esos": "Staff shares"}
MIN_CONFIDENCE = 0.8
DARK = 200  # includes the grey outer border

_engine: Any = None
_lock = threading.Lock()


def is_insider_filing(a: Announcement) -> bool:
    return bool(a.image) and bool(TITLE.search(a.title))


# ---- reading a form ---------------------------------------------------------

def _runs(flags: Any) -> list[tuple[int, int]]:
    """Start and end (exclusive) of each stretch of True."""
    out, start = [], None
    for i, f in enumerate([*flags, False]):
        if f and start is None:
            start = i
        elif not f and start is not None:
            out.append((start, i))
            start = None
    return out


def table_cells(gray: Any) -> list[list[Any]]:
    """The form's 10-column table as rows of cell images, header first."""
    dark = gray < DARK
    lines = _runs(dark.mean(axis=1) > 0.85)
    rows = []
    for (_, top), (bottom, _) in zip(lines, lines[1:]):
        if bottom - top < 12:
            continue
        cols = _runs(dark[top:bottom].mean(axis=0) > 0.98)
        if len(cols) == len(COLUMNS) + 1:
            rows.append([gray[top:bottom, a:b] for (_, a), (b, _) in zip(cols, cols[1:])])
    return rows


def read_cell(cell: Any) -> tuple[str, float]:
    """Text of one cell and the lowest confidence among its lines."""
    import numpy as np
    from PIL import Image

    global _engine
    texts, confidence = [], 1.0
    for top, bottom in _runs((cell < 160).any(axis=1)):
        if bottom - top < 4:  # dots, commas and hyphens never stand alone on a line
            continue
        line = cell[max(0, top - 2): bottom + 2]
        ink = np.flatnonzero((line < 160).any(axis=0))
        line = np.pad(line[:, ink[0]: ink[-1] + 1], ((4, 4), (8, 8)), constant_values=255)
        img = Image.fromarray(line).convert("RGB")
        img = img.resize((img.width * 3, img.height * 3), Image.LANCZOS)
        with _lock:
            if _engine is None:
                from rapidocr_onnxruntime import RapidOCR
                _engine = RapidOCR()
            found, _ = _engine(np.array(img), use_det=False, use_cls=False, use_rec=True)
        if not found:
            return "", 0.0
        texts.append(str(found[0][0]).strip())
        confidence = min(confidence, float(found[0][1]))
    return " ".join(texts), confidence


def number(text: str) -> float | None:
    t = text.replace(" ", "").rstrip("%")
    return float(t.replace(",", "")) if re.fullmatch(r"\d{1,3}(,\d{3})+(\.\d+)?|\d+(\.\d+)?", t) else None


def split_person(text: str) -> tuple[str, str | None]:
    """'Ali Abbas (Executive)' -> name and role. OCR sometimes drops the opening bracket."""
    text = re.sub(r"\(?\b(\d{13}|\d{5}-\d{7}-\d)\b\)?", "", text)  # never keep national ID numbers
    name, bracket, role = text.rpartition("(")  # the last one: "X (Pvt.) Ltd (Substantial Shareholder)"
    if not bracket:
        if not (m := ROLE.search(text)):
            return " ".join(text.split()).strip(" )"), None
        name, role = text[: m.start()], m.group(1)
    role = re.sub(r";\s*null\b", "", role.strip(" )"))
    return " ".join(name.split()), role or None


def parse_row(c: dict[str, str], filed: date) -> dict[str, Any] | None:
    """One transaction, or None if anything essential doesn't make sense."""
    try:
        day = date.fromisoformat(c["date"].replace(" ", ""))
    except ValueError:
        return None
    shares, rate, held, pct = (number(c[k]) for k in ("shares", "rate", "held", "held_pct"))
    name, role = split_person(c["person"])
    if not name or not c["nature"] or day > filed or not shares or shares % 1 or rate is None:
        return None
    if held is not None and held % 1:
        held = None
    if pct is not None and pct > 100:
        pct = None
    nature = c["nature"].strip()
    kind = ACTIONS.get(nature.lower(), nature.capitalize())
    return {"date": day.isoformat(), "person": name, "role": role, "action": kind, "market": c["market"], "shares": int(shares),
            "price": rate or None, "held": int(held) if held is not None else None, "held_pct": pct}


def read_form(image: bytes, filed: date) -> list[dict[str, Any]]:
    """Every transaction on a form; empty if there is no table or any of it can't be trusted."""
    import numpy as np
    from PIL import Image

    table = table_cells(np.array(Image.open(io.BytesIO(image)).convert("L")))
    out = []
    for cells in table[1:]:  # the first row is the heading
        read = [read_cell(x) for x in cells]
        text = {k: t for k, (t, _) in zip(COLUMNS, read)}
        conf = {k: c for k, (_, c) in zip(COLUMNS, read)}
        for k in ("held", "held_pct"):  # useful but not essential: leave blank if unsure
            if conf[k] < MIN_CONFIDENCE:
                text[k] = ""
        row = parse_row(text, filed)
        # Names may be a letter off; figures may not.
        if row is None or min(conf[k] for k in ("date", "nature", "shares", "rate")) < MIN_CONFIDENCE:
            return []
        out.append(row)
    return out


# ---- storing and summarising ------------------------------------------------

async def read_filings(page: CompanyPage) -> int:
    """Read forms not seen before. Returns how many were read."""
    done = {r["image"] for r in db.execute("SELECT image FROM insider_filings WHERE symbol = ?", (page.symbol,))}
    count = 0
    for a in page.announcements:
        if not is_insider_filing(a) or a.image in done:
            continue
        try:
            filed = datetime.strptime(a.date, "%b %d, %Y").date()
            image = await psx.fetch_image(a.image)
        except Exception as exc:  # not stored, so it is tried again next time
            log.warning("insider form %s: %s", a.image, exc)
            continue
        try:
            rows = await run_in_threadpool(read_form, image, filed)
        except Exception as exc:
            log.warning("could not read insider form %s: %s", a.image, exc)
            rows = []
        db.execute(
            "INSERT OR REPLACE INTO insider_filings (image, symbol, filed, pdf, read_at, data) VALUES (?, ?, ?, ?, ?, ?)",
            (a.image, page.symbol, filed.isoformat(), a.url, db.now_iso(), json.dumps(rows)),
        )
        done.add(a.image)
        count += 1
    return count


def history(symbol: str, today: date | None = None) -> dict[str, Any]:
    rows = db.execute("SELECT * FROM insider_filings WHERE symbol = ? ORDER BY filed, image", (symbol,))
    return summarise([{**dict(r), "data": json.loads(r["data"])} for r in rows], today)


def summarise(filings: list[dict[str, Any]], today: date | None = None) -> dict[str, Any]:
    trades: list[dict[str, Any]] = []
    unread = []
    seen: set[tuple] = set()
    for f in filings:
        link = f["pdf"] or f"{BASE_URL}/download/image/{f['image']}"
        if not f["data"]:
            unread.append({"filed": f["filed"], "url": link})
            continue
        keys = set()
        for t in f["data"]:
            # The same trade is sometimes filed twice. Within one form, equal rows are separate trades.
            key = (t["person"].lower().replace(" ", ""), t["date"], t["action"], t["market"], t["shares"], t["price"], t["held"])
            keys.add(key)
            if key not in seen:
                trades.append({**t, "filed": f["filed"], "url": f"{BASE_URL}/download/image/{f['image']}"})
        seen |= keys
    trades.sort(key=lambda t: (t["date"], t["filed"]), reverse=True)
    unread.sort(key=lambda u: u["filed"], reverse=True)

    since = ((today or date.today()) - timedelta(days=183)).isoformat()
    recent = [t for t in trades if t["date"] >= since]

    def total(action: str) -> dict[str, Any]:
        # Futures are bets on the price, often bought and sold in pairs; no shares change hands.
        own = [t for t in recent if t["action"] == action and "future" not in t["market"].lower()]
        return {"shares": sum(t["shares"] for t in own), "value": sum(t["shares"] * (t["price"] or 0) for t in own),
                "people": len({t["person"].lower().replace(" ", "") for t in own})}

    return {"trades": trades, "unread": unread, "bought": total("Bought"), "sold": total("Sold")}

"""Does the company pay dividends, and how much?

PSX shows no dividend table we can read, so the evidence comes from:
1. Results letters (PDFs linked from the company page). The board's dividend
   decision is in the first page or two. Text PDFs are read with rules;
   scanned ones are read by Claude when credentials are configured.
2. Announcement titles such as "Credit of Interim Cash Dividend", which prove
   a dividend was paid even when the amount isn't known.

Each letter is read once and the result is stored in the database.
"""

from __future__ import annotations

import base64
import io
import json
import logging
import re
from datetime import date, datetime, timedelta
from typing import Any, Literal

from pydantic import BaseModel, Field

from .. import db
from ..config import settings
from ..parser import Announcement, CompanyPage
from .valuation import ttm_dividends, yearly_dividends

log = logging.getLogger(__name__)

RESULTS = re.compile(r"financial results|results for the|quarterly accounts|annual accounts", re.I)
DIVIDEND_TITLE = re.compile(r"dividend", re.I)
SECTION_END = re.compile(r"\(\s*i{1,3}v?\s*\)|\bbonus\b|\bright\s+shares\b|book closure|the above entitlement", re.I)
EARLIER = re.compile(r"already (been )?paid|in addition to|previously (declared|paid)|paid earlier", re.I)
RS_PER_SHARE = re.compile(r"Rs\.?\s*([\d]+(?:\.\d+)?)\s*/?-?\s*(?:per|/)\s*(?:ordinary\s+)?share", re.I)
PERCENT = re.compile(r"([\d]+(?:\.\d+)?)\s*(?:%|percent)", re.I)
NIL = re.compile(r"\bnil\b|\bno (cash )?dividend\b|not (been )?(declared|recommended|announced)", re.I)
BONUS = re.compile(r"bonus shares?[^.]{0,80}?([\d]+(?:\.\d+)?)\s*(?:%|percent)", re.I)


def is_results_letter(a: Announcement) -> bool:
    return bool(a.url) and bool(RESULTS.search(a.title)) and "transmission" not in a.title.lower()


def announcement_date(a: Announcement) -> datetime | None:
    try:
        return datetime.strptime(a.date, "%b %d, %Y")
    except ValueError:
        return None


def parse_dividend_text(text: str, face_value: float = 10.0) -> dict[str, Any]:
    """Read the board's cash-dividend decision from a results letter."""
    flat = " ".join(text.split())
    out: dict[str, Any] = {
        "readable": len(flat) > 200,
        "cash_per_share": None,
        "cash_percent": None,
        "kind": None,
        "none_declared": False,
        "bonus_percent": None,
        "snippet": None,
    }
    if not out["readable"]:
        return out

    if m := BONUS.search(flat):
        if not NIL.search(flat[m.start():m.end() + 20]):
            out["bonus_percent"] = float(m.group(1))

    for m in re.finditer(r"cash\s+dividend", flat, re.I):
        segment = flat[m.start(): m.start() + 400]
        end = SECTION_END.search(segment, 15)
        if end:
            segment = segment[: end.start()]
        # Drop sentences about dividends paid earlier in the year.
        current = " ".join(s for s in re.split(r"(?<=\.)\s", segment) if not EARLIER.search(s))
        rs, pc = RS_PER_SHARE.search(current), PERCENT.search(current)
        if rs or pc:
            out["cash_per_share"] = float(rs.group(1)) if rs else float(pc.group(1)) / 100 * face_value
            out["cash_percent"] = float(pc.group(1)) if pc else (out["cash_per_share"] / face_value * 100)
            kind = re.search(r"\b(interim|final|special)\b", current, re.I)
            out["kind"] = kind.group(1).lower() if kind else None
            out["snippet"] = current[:220]
            return out
        if NIL.search(current) or "___" in current:
            out["none_declared"] = True
            out["snippet"] = current[:220]
    return out


def pdf_text(pdf: bytes, pages: int = 3) -> str:
    from pypdf import PdfReader

    try:
        reader = PdfReader(io.BytesIO(pdf))
        return " ".join((p.extract_text() or "") for p in reader.pages[:pages])
    except Exception as exc:
        log.info("could not read PDF text: %s", exc)
        return ""


def first_pages(pdf: bytes, pages: int = 2) -> bytes:
    from pypdf import PdfReader, PdfWriter

    reader = PdfReader(io.BytesIO(pdf))
    writer = PdfWriter()
    for p in reader.pages[:pages]:
        writer.add_page(p)
    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()


# ---- Claude, for scanned letters ------------------------------------------

class LetterDividend(BaseModel):
    dividend_declared: Literal["yes", "no", "unclear"] = Field(
        description="Did the board declare or recommend a NEW cash dividend in this letter?"
    )
    cash_per_share_rs: float | None = Field(description="Rupees per share of the new cash dividend, if stated")
    cash_percent: float | None = Field(description="The new cash dividend as a percentage of face value, if stated")
    kind: Literal["interim", "final", "special"] | None
    bonus_percent: float | None = Field(description="Bonus shares declared, as a percentage, if any")
    quote: str = Field(description="The sentence the answer is based on, copied from the letter")


LETTER_PROMPT = (
    "This is a letter from a company listed on the Pakistan Stock Exchange announcing its financial "
    "results. Find the board's decision on dividends in this letter. Only count dividends declared or "
    "recommended in this letter, not ones paid earlier. If the amount is left blank, written as NIL or "
    "dashes, the answer is no."
)


def claude_read_letter(pdf: bytes, face_value: float) -> dict[str, Any]:
    import anthropic

    client = anthropic.Anthropic()
    data = base64.standard_b64encode(first_pages(pdf)).decode()
    response = client.beta.messages.create(
        model=settings.llm_model,
        max_tokens=4000,
        betas=["server-side-fallback-2026-07-01"],
        fallbacks="default",
        output_config={
            "effort": "low",
            "format": {"type": "json_schema", "schema": LetterDividend.model_json_schema()},
        },
        messages=[{
            "role": "user",
            "content": [
                {"type": "document", "source": {"type": "base64", "media_type": "application/pdf", "data": data}},
                {"type": "text", "text": LETTER_PROMPT},
            ],
        }],
    )
    if response.stop_reason == "refusal":
        raise RuntimeError("Claude declined to read this letter")
    text = next((b.text for b in response.content if b.type == "text"), "")
    r = LetterDividend.model_validate_json(text)
    per_share = r.cash_per_share_rs
    if per_share is None and r.cash_percent is not None:
        per_share = r.cash_percent / 100 * face_value
    return {
        "readable": r.dividend_declared != "unclear",
        "cash_per_share": per_share if r.dividend_declared == "yes" else None,
        "cash_percent": (r.cash_percent if r.cash_percent is not None else (per_share / face_value * 100 if per_share else None))
        if r.dividend_declared == "yes" else None,
        "kind": r.kind,
        "none_declared": r.dividend_declared == "no",
        "bonus_percent": r.bonus_percent,
        "snippet": r.quote[:220],
    }


# ---- Reading letters and summarising ---------------------------------------

def stored_letters(symbol: str) -> dict[str, dict[str, Any]]:
    rows = db.execute("SELECT url, data FROM dividend_letters WHERE symbol = ?", (symbol,))
    return {r["url"]: json.loads(r["data"]) for r in rows}


async def read_letters(page: CompanyPage, use_claude: bool, limit: int = 5) -> int:
    """Download and read results letters not read before. Returns how many were read."""
    from .. import psx

    done = stored_letters(page.symbol)
    face = page.face_value or 10.0
    read = 0
    for a in [a for a in page.announcements if is_results_letter(a)][:limit]:
        prev = done.get(a.url)
        # Skip letters already settled. Ones where rules found no decision are
        # retried with Claude once it's configured.
        settled = prev and (prev.get("cash_per_share") or prev.get("none_declared") or prev.get("method") == "claude")
        if prev and (settled or not use_claude):
            continue
        try:
            pdf = await psx.fetch_pdf(a.url)
        except Exception as exc:
            log.warning("letter %s: %s", a.url, exc)
            continue
        result = parse_dividend_text(pdf_text(pdf), face)
        result["method"] = "text"
        if not (result["readable"] and (result["cash_per_share"] or result["none_declared"])) and use_claude:
            try:
                from starlette.concurrency import run_in_threadpool

                result = {**await run_in_threadpool(claude_read_letter, pdf, face), "method": "claude"}
            except Exception as exc:
                log.warning("Claude letter read failed for %s: %s", a.url, exc)
        result.update(date=a.date, title=a.title, url=a.url)
        db.execute(
            "INSERT OR REPLACE INTO dividend_letters (url, symbol, read_at, data) VALUES (?, ?, ?, ?)",
            (a.url, page.symbol, db.now_iso(), json.dumps(result)),
        )
        db.bump_data_version()
        read += 1
    return read


def dividend_summary(page: CompanyPage, ttm_eps: float | None = None, today: datetime | None = None, fund: dict[str, Any] | None = None) -> dict[str, Any]:
    today = today or datetime.now()
    year_ago = today - timedelta(days=365)
    letters = stored_letters(page.symbol)

    declared = []
    for info in letters.values():
        if info.get("cash_per_share"):
            d = _parse_date(info.get("date"))
            declared.append({
                "date": info.get("date"),
                "kind": info.get("kind"),
                "per_share": round(info["cash_per_share"], 2),
                "percent": info.get("cash_percent"),
                "bonus_percent": info.get("bonus_percent"),
                "url": info.get("url"),
                "quote": info.get("snippet"),
                "in_last_year": bool(d and d >= year_ago),
                "_d": d,
            })
    declared.sort(key=lambda x: x["_d"] or datetime.min, reverse=True)
    for x in declared:
        x.pop("_d")

    paid_titles = [
        {"date": a.date, "title": a.title, "url": a.url}
        for a in page.announcements
        if DIVIDEND_TITLE.search(a.title) and not RESULTS.search(a.title)
        and (announcement_date(a) or datetime.min) >= year_ago
    ]
    nothing_declared = [i for i in letters.values() if i.get("none_declared")]
    # Letters where no decision was found: scanned, or only financial statements.
    undecided = [i for i in letters.values() if not (i.get("cash_per_share") or i.get("none_declared"))]

    ttm_dps = sum(x["per_share"] for x in declared if x["in_last_year"]) or None
    # PSX lists only the latest few results filings. If the oldest one we read
    # is less than a year old, dividends from earlier in the year may be missing,
    # so the 12-month figures are a minimum.
    letter_dates = [d for d in (_parse_date(i.get("date")) for i in letters.values()) if d]
    partial = bool(ttm_dps) and (not letter_dates or min(letter_dates) > year_ago)
    # Ex-dividend history covers the whole year, so prefer it where it has any.
    paid = (fund or {}).get("dividends") or []
    source = "results letters on PSX"
    if recent := ttm_dividends(paid, today.date()):
        ttm_dps, partial, source = recent, False, "Yahoo Finance ex-dividend dates"
    # Only say "no dividend" when every letter we read says so; one where we
    # found no decision might hold one.
    if declared or paid_titles or recent:
        status = "Pays dividends"
    elif (letters and not undecided and nothing_declared) or paid:  # paid before, but not in the last year
        status = "No recent dividend"
    else:
        status = "Unknown"

    price = page.price
    return {
        "status": status,
        "dps_last_12m": ttm_dps,
        "yield_pct": ttm_dps / price * 100 if ttm_dps and price else None,
        "payout_ratio_pct": ttm_dps / ttm_eps * 100 if ttm_dps and ttm_eps and ttm_eps > 0 else None,
        "declared": declared,
        "source": source,
        "by_year": _by_year(paid, (fund or {}).get("history_from"), today.year),
        "months": _months(paid, (fund or {}).get("history_from"), today.date()),
        "sustainability": _sustainability(ttm_dps, ttm_eps, partial),
        "paid_announcements": paid_titles,
        "last_12m_is_minimum": partial,
        "covers_since": min(letter_dates).strftime("%b %-d, %Y") if letter_dates else None,
        "letters_read": len(letters),
        "letters_undecided": len(undecided),
        "complete": bool(declared) or not undecided,
    }


def _months(paid: list[dict[str, Any]], since: str | None, today: date) -> list[dict[str, Any]]:
    """For each calendar month: in how many of the years on record it had a dividend.

    "Usual" means at least half of them, and at least twice. Months are those of
    the ex-dividend date; the cash normally arrives some weeks later.
    """
    if not paid or not since:
        return []
    start = date.fromisoformat(since)
    out = []
    for m in range(1, 13):
        chances = sum((start.year, start.month) < (y, m) <= (today.year, today.month) for y in range(start.year, today.year + 1))
        times = len({d["date"][:4] for d in paid if int(d["date"][5:7]) == m})
        out.append({"month": m, "times": times, "chances": max(chances, times), "usual": times >= 2 and times * 2 >= chances})
    return out


def _by_year(paid: list[dict[str, Any]], since: str | None, this_year: int) -> list[dict[str, Any]]:
    """Dividends per share by calendar year; years we have no history for are left out."""
    if not paid or not since:
        return []
    totals = yearly_dividends(paid)
    first = int(since[:4]) + (since[5:7] > "01")
    return [{"year": y, "amount": round(totals.get(y, 0), 2), "partial": y == this_year,
             "payments": [{"date": d["date"], "amount": round(d["amount"], 2)} for d in paid if d["date"][:4] == str(y)]} for y in range(first, this_year + 1)]


def _sustainability(dps: float | None, eps: float | None, partial: bool) -> dict[str, str] | None:
    if not dps or eps is None:
        return None
    if eps <= 0:
        return {"level": "Weak", "why": "The company is making a loss, so dividends come from savings or borrowing."}
    payout = dps / eps * 100
    if payout > 100:
        return {"level": "Weak", "why": f"It pays out more than it earns ({payout:.0f}% of profit), which can't go on for long."}
    if partial:
        return None  # only a minimum payout is known
    if payout > 80:
        return {"level": "Fair", "why": f"It pays out {payout:.0f}% of profit, leaving little room if profit falls."}
    return {"level": "Good", "why": f"It pays out {payout:.0f}% of profit, so there is room to keep paying if profit dips."}


def _parse_date(s: str | None) -> datetime | None:
    try:
        return datetime.strptime(s, "%b %d, %Y") if s else None
    except ValueError:
        return None

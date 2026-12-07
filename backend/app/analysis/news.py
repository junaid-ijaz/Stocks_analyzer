"""What might each company announcement mean for the share price?

Two analysers:
- rules: keyword matching, always available, free.
- claude: reads every recent announcement in the context of the company's
  numbers. Used when Anthropic credentials are configured; results are cached
  per announcement so each one is analysed once.

Neither predicts prices. They classify the event and estimate how much it
usually matters, and the UI says so.
"""

from __future__ import annotations

import json
import logging
import re
from typing import Any, Literal

from pydantic import BaseModel, Field

from .. import db
from ..config import settings
from ..parser import Announcement, CompanyPage

log = logging.getLogger(__name__)

Sentiment = Literal["positive", "negative", "neutral"]
Impact = Literal["high", "medium", "low"]

ROUTINE = re.compile(
    r"transmission of|notice of|board meeting|briefing session|agm|eogm|annual general|"
    r"dissemination|video recording|presentation|change in time|rescheduled|book closure|"
    r"election of directors|shareholders",
    re.I,
)
POSITIVE = [
    (re.compile(r"discovery", re.I), "high", "Discovery: adds to reserves and future revenue"),
    (re.compile(r"bonus|buy[- ]?back", re.I), "medium", "Bonus shares or buy-back: usually welcomed by investors"),
    (re.compile(r"dividend|payout|credit of .*(cash|interim|final)", re.I), "medium", "Dividend: cash returned to shareholders"),
    (re.compile(r"contract|award|order|agreement|expansion|commission|capacity", re.I), "medium", "New business or expansion"),
    (re.compile(r"upgrade", re.I), "medium", "Credit rating upgrade"),
]
NEGATIVE = [
    (re.compile(r"\b(default|winding up|insolven|fraud|suspen|delist)", re.I), "high", "Serious risk event"),
    (re.compile(r"\b(shut ?down|fire|accident|strike|halt(ed)?)\b|\bclosure\b(?! of (the )?(share|book|register|transfer))(?<!book closure)(?<!books closure)", re.I), "high", "Operations disrupted"),
    (re.compile(r"\b(penalty|show cause|litigation|court|tax demand|non-compliance)\b", re.I), "medium", "Legal or regulatory issue"),
    (re.compile(r"downgrade|resign", re.I), "medium", "Downgrade or key person leaving"),
    (re.compile(r"right[s]? (issue|shares)", re.I), "medium", "Rights issue: may dilute existing shareholders"),
]
RESULTS = re.compile(r"financial results|results for the|quarterly accounts|annual accounts", re.I)


def rule_analysis(item: Announcement, momentum: dict[str, Any] | None) -> dict[str, Any]:
    title = item.title
    if RESULTS.search(title) and not re.search(r"transmission", title, re.I):
        sentiment: Sentiment = "neutral"
        why = "Financial results: the impact depends on the numbers."
        if momentum:
            score = momentum["score"]
            sentiment = "positive" if score >= 60 else "negative" if score <= 40 else "neutral"
            why = f"Financial results. {momentum['detail']}."
        return {"sentiment": sentiment, "impact": "high", "event_type": "Earnings", "summary": why}
    for pattern, impact, why in NEGATIVE:
        if pattern.search(title):
            return {"sentiment": "negative", "impact": impact, "event_type": "Risk", "summary": why}
    for pattern, impact, why in POSITIVE:
        if pattern.search(title):
            return {"sentiment": "positive", "impact": impact, "event_type": "Corporate action", "summary": why}
    if ROUTINE.search(title):
        return {"sentiment": "neutral", "impact": "low", "event_type": "Routine", "summary": "Routine filing; rarely moves the price."}
    return {"sentiment": "neutral", "impact": "low", "event_type": "Other", "summary": "No clear signal from the title."}


# ---- Claude ---------------------------------------------------------------

class ItemAnalysis(BaseModel):
    index: int
    sentiment: Sentiment
    impact: Impact
    event_type: str = Field(description="Short label, e.g. Earnings, Dividend, Discovery, Regulatory, Routine")
    summary: str = Field(description="One or two plain-English sentences for a retail investor")


class BatchAnalysis(BaseModel):
    items: list[ItemAnalysis]


SYSTEM = (
    "You analyse corporate announcements from companies listed on the Pakistan Stock Exchange "
    "for retail investors. For each announcement, judge how it is likely to affect the share "
    "price, using the company figures provided. Routine filings (notices, transmissions of "
    "reports, meeting schedules) are neutral with low impact. Use only the information given; "
    "if a title alone cannot tell you the direction, say so and mark it neutral. Never give "
    "buy or sell advice."
)


def _company_context(page: CompanyPage, val: dict[str, Any], qual: dict[str, Any]) -> str:
    return json.dumps({
        "symbol": page.symbol,
        "name": page.name,
        "sector": page.sector,
        "price": page.price,
        "pe_ttm": page.pe_ttm,
        "valuation_label": val.get("label"),
        "quality_score": qual.get("score"),
        "annual": page.annual,
        "quarterly": page.quarterly,
    })


def claude_available() -> bool:
    """True when the SDK can find credentials: an env var or an `ant auth login` profile.

    The client doesn't check credentials until the first request, so look for them here.
    """
    import os
    from pathlib import Path

    if not settings.use_llm:
        return False
    if os.environ.get("ANTHROPIC_API_KEY") or os.environ.get("ANTHROPIC_AUTH_TOKEN"):
        return True
    config_home = Path(os.environ.get("XDG_CONFIG_HOME", Path.home() / ".config"))
    return (config_home / "anthropic").is_dir()


def claude_analysis(page: CompanyPage, items: list[Announcement], val: dict, qual: dict) -> dict[int, dict[str, Any]]:
    import anthropic

    client = anthropic.Anthropic()
    listing = "\n".join(f"{i}. [{a.date}] ({a.category}) {a.title}" for i, a in enumerate(items))
    response = client.beta.messages.create(
        model=settings.llm_model,
        max_tokens=16000,
        betas=["server-side-fallback-2026-07-01"],
        fallbacks="default",
        system=SYSTEM,
        output_config={
            "effort": "low",
            "format": {"type": "json_schema", "schema": BatchAnalysis.model_json_schema()},
        },
        messages=[{
            "role": "user",
            "content": f"Company data:\n{_company_context(page, val, qual)}\n\nAnnouncements:\n{listing}",
        }],
    )
    if response.stop_reason == "refusal":
        raise RuntimeError("Claude declined to analyse these announcements")
    text = next((b.text for b in response.content if b.type == "text"), "")
    batch = BatchAnalysis.model_validate_json(text)
    return {it.index: it.model_dump(exclude={"index"}) for it in batch.items if 0 <= it.index < len(items)}


def analyse_news(
    page: CompanyPage, val: dict[str, Any], qual: dict[str, Any], use_claude: bool, limit: int = 15
) -> list[dict[str, Any]]:
    items = sorted(page.announcements, key=_date_key, reverse=True)[:limit]
    momentum = qual.get("parts", {}).get("momentum")
    results: list[dict[str, Any]] = []
    pending: list[int] = []
    seen_results = False

    for i, item in enumerate(items):
        cached = db.get_news_analysis(item.url) if item.url else None
        if cached:
            analysis = cached
        else:
            # The latest quarter's numbers only describe the newest results filing.
            is_results = bool(RESULTS.search(item.title)) and "transmission" not in item.title.lower()
            analysis = {**rule_analysis(item, momentum if is_results and not seen_results else None), "source": "rules"}
            seen_results = seen_results or is_results
            if use_claude and item.url:
                pending.append(i)
        results.append({**item.__dict__, **analysis})

    if pending and use_claude:
        try:
            done = claude_analysis(page, [items[i] for i in pending], val, qual)
            for local, analysis in done.items():
                i = pending[local]
                analysis["source"] = "claude"
                db.save_news_analysis(items[i].url, page.symbol, analysis)
                results[i] = {**items[i].__dict__, **analysis}
        except Exception as exc:  # keep the rule-based answers if Claude fails
            log.warning("Claude news analysis failed for %s: %s", page.symbol, exc)
    return results


def _date_key(a: Announcement):
    from datetime import datetime

    try:
        return datetime.strptime(a.date, "%b %d, %Y")
    except ValueError:
        return datetime.min


def news_summary(news: list[dict[str, Any]]) -> dict[str, Any]:
    weight = {"high": 3, "medium": 2, "low": 1}
    score = sum(
        weight[n["impact"]] * (1 if n["sentiment"] == "positive" else -1 if n["sentiment"] == "negative" else 0)
        for n in news[:10]
    )
    tone = "Positive" if score >= 3 else "Negative" if score <= -3 else "Mixed / neutral"
    return {"tone": tone, "score": score}

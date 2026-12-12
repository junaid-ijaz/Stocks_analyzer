"""Buying and selling prices, weighing everything good and bad about a company.

Start from a normal safety discount (25% below fair value). Each good point
makes it smaller, each bad point makes it bigger: a strong, predictable company
is worth buying nearer its fair value than a weak or uncertain one. Every point
is returned with its reason, so the page can show the whole calculation.

The points are judgement, not statistics. All of them are in this file.
"""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any

from ..config import settings
from ..parser import Announcement, CompanyPage
from .common import PKT, clamp
from .news import _date_key, news_summary

WARNING_POINTS = {"High": 5, "Medium": 2}
# Left out of the warnings: a high price mustn't move the price we'd pay, and dividends have their own row.
NOT_WARNINGS = {"Expensive price", "Expensive against its past", "Dividend may be cut"}
DEALBREAKERS = {"Making losses", "No reliable profit", "Negative equity", "Not trading"}
STEP = 7  # points between the aggressive, moderate and conservative prices
HOLD_FROM = 35  # selling point: fair value + (35 - safety discount)%, so better companies are held longer


def recent_news(news: list[dict[str, Any]], now: datetime | None = None) -> list[dict[str, Any]]:
    """Last 6 months, without results (already in the health score) and dividends (own row)."""
    since = (now or datetime.now(PKT)).replace(tzinfo=None) - timedelta(days=183)
    return [
        n for n in news
        if n["event_type"] not in ("Earnings", "Dividend") and "dividend" not in n["title"].lower()
        and _date_key(Announcement(**{k: n[k] for k in ("date", "title", "category", "url")})) >= since
    ]


def factors(v: dict[str, Any], q: dict[str, Any], d: dict[str, Any], risk: dict[str, Any], tech: dict[str, Any], data: dict[str, Any], news: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """What changes the safety discount. Negative points are good: a smaller discount."""
    out: list[dict[str, Any]] = []

    def add(name: str, points: int, why: str) -> None:
        out.append({"name": name, "points": points, "why": why})

    score = q["score"]
    if score is None:
        add("Financial health", 6, "There isn't enough data to score its finances, so we play safe.")
    else:
        points = -6 if score >= 80 else -4 if score >= 70 else -1 if score >= 60 else 3 if score >= 45 else 8
        why = f"Scores {score}/100 for profit, growth, debt and cash ({q['grade'].lower()})."
        if points < 0 and q["strengths"]:
            why += f" Strengths: {'; '.join(q['strengths'][:3])}."
        add("Financial health", points, why)

    conf = v["confidence"] or "Low"
    add("How sure we are of fair value", {"High": -3, "Medium": 2}.get(conf, 7), f"{conf} confidence. {v['confidence_reason'] or ''}".strip())

    for i in risk["items"]:
        if i["level"] in WARNING_POINTS and i["title"] not in NOT_WARNINGS:
            add(f"Warning: {i['title'].lower()}", WARNING_POINTS[i["level"]], i["why"])
    sector = [i for i in risk["items"] if i["level"] == "Sector"]
    if sector:
        add("Industry risk", 2, " ".join(i["why"] for i in sector))

    s = d.get("sustainability")
    if s:
        add("Dividends", {"Good": -2, "Weak": 3}.get(s["level"], 0), s["why"])
    else:
        add("Dividends", 0, "No clear dividend record, so it doesn't count either way.")

    if not tech["available"]:
        add("Price trend", 0, "Not enough daily prices to read a trend.")
    elif tech["trend"] == "Negative":
        add("Price trend", 3, "The price is trending down and may get cheaper.")
    elif tech["trend"] == "Positive":
        add("Price trend", -2, "The price is trending up: other investors agree.")
    else:
        add("Price trend", 0, "The price is moving sideways.")
    if (tech.get("rsi") or 0) >= 70:
        add("Risen too fast", 2, f"RSI is {tech['rsi']:.0f}: after a fast rise, prices often dip.")

    recent = recent_news(news)
    tone = news_summary(recent)["tone"] if recent else "Mixed / neutral"
    add("Recent news", {"Positive": -1, "Negative": 3}.get(tone, 0), {
        "Positive": "Company announcements in the last 6 months are mostly good.",
        "Negative": "Company announcements in the last 6 months are mostly bad.",
    }.get(tone, "No strong good or bad announcements in the last 6 months."))

    if data["pct"] < 85:
        add("Missing information", 6 if data["pct"] < 60 else 3, f"We couldn't get its {', '.join(m.lower() for m in data['missing'])}.")
    return out


def dealbreakers(v: dict[str, Any], q: dict[str, Any], risk: dict[str, Any]) -> list[str]:
    """Problems no discount makes up for."""
    out = [i["why"] for i in risk["items"] if i["title"] in DEALBREAKERS or (i["title"] == "Interest burden" and i["level"] == "High")]
    if not out and v["label"] == "Loss-making":
        out.append(v.get("note") or "It isn't making a reliable profit.")
    if not out and risk["overall"] == "High" and (q["score"] is None or q["score"] < 45):
        out.append("Its finances are weak and it has serious warning signs.")
    return out


def review_price(entry: float, support: list[float]) -> tuple[float, str]:
    """Where to stop and re-check: just under support, 5-20% below what you paid."""
    under = [s for s in support if s < entry]
    if under:
        p = clamp(max(under) * 0.97, entry * 0.80, entry * 0.95)
        return p, f"near recent support of Rs {max(under):,.2f}, and 5–20% below a buying price of Rs {entry:,.2f}"
    return entry * 0.85, f"15% below a buying price of Rs {entry:,.2f}, as there is no support level nearby"


def plan(page: CompanyPage, v: dict[str, Any], q: dict[str, Any], d: dict[str, Any], risk: dict[str, Any], tech: dict[str, Any], data: dict[str, Any], news: list[dict[str, Any]]) -> dict[str, Any]:
    fv, price = v["fair_value"], page.price
    found = factors(v, q, d, risk, tech, data, news)
    base = settings.margin_base
    raw = base + sum(f["points"] for f in found)
    margin = int(clamp(raw, settings.margin_min, settings.margin_max))
    avoid = dealbreakers(v, q, risk)
    out: dict[str, Any] = {
        "factors": found, "base_margin": base, "raw_margin": raw, "margin": margin,
        "margin_min": settings.margin_min, "margin_max": settings.margin_max,
        "avoid": avoid, "strategies": [], "position": None, "sell": None, "review": None, "tip": None,
    }
    if fv is None or not price or v["label"] == "Check the data":
        label = "Avoid" if avoid else "No price"
        text = "We wouldn't buy this now. " + " ".join(avoid) if avoid else v.get("note") or "There isn't enough data to estimate what it is worth."
        return {**out, "action": label, "if_not_owned": text, "if_owned": "Find out whether the problem is being fixed before keeping it." if avoid else "We can't set a selling price without a fair value."}

    hold = max(0, HOLD_FROM - margin)
    some, rest = fv, fv * (1 + hold / 100)
    out["sell"] = {"some": some, "rest": rest, "hold_pct": hold}

    owner = (
        f"Rs {price:,.2f} is past our selling price. Consider selling." if price >= rest
        else f"The price has reached fair value. Consider selling part, and the rest near Rs {rest:,.2f}." if price >= some
        else f"Hold. Consider selling part at Rs {some:,.2f}" + (f" and the rest near Rs {rest:,.2f}." if hold else " or above.")
    )
    if avoid:
        return {**out, "action": "Avoid",
                "if_not_owned": "We wouldn't buy this at any price until it improves. " + " ".join(avoid),
                "if_owned": "Consider selling: a low price doesn't make up for these problems."}

    out["strategies"] = [
        {"name": n, "margin": m / 100, "price": fv * (1 - m / 100)}
        for n, m in (("Conservative", margin + STEP), ("Moderate", margin), ("Aggressive", margin - STEP))
    ]
    low, buy, high = (s["price"] for s in out["strategies"])
    out["position"] = "Below preferred buying range" if price < low else "Above preferred buying range" if price > high else "Within buying range"
    level, why = review_price(min(price, buy), tech.get("support") or [])
    out["review"] = {"price": level, "why": why}

    if price <= buy:
        action, text = "Buy", f"At Rs {price:,.2f} it is at or below our buying price of Rs {buy:,.2f}."
        if tech["trend"] == "Negative" or (tech.get("rsi") or 0) >= 70:
            out["tip"] = "The timing isn't ideal, so consider buying in 3 parts over a few weeks instead of all at once."
    elif price <= high:
        action, text = "Almost", f"It is close. We'd wait for Rs {buy:,.2f}; only a bold investor would buy at Rs {price:,.2f}."
    elif price < some:
        action, text = "Wait", f"Wait for Rs {buy:,.2f}, which is {(1 - buy / price) * 100:.0f}% lower. Today's price leaves too little room for error."
    else:
        action, text = "Expensive", f"Don't buy now: it costs more than we think it is worth. Our buying price is Rs {buy:,.2f}."
    return {**out, "action": action, "if_not_owned": text, "if_owned": owner}

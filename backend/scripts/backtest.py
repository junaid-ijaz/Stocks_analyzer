"""Private backtest: had we used today's fair value rules on past dates, were the calls right?

For each test date D, every company's PSX page is rebuilt "as of D": the price then, and only
results that were public by then. Our valuation runs on that, and we compare its calls with what
the shares really did over the next 1, 3 and 6 months, against the average company.

Reads the database read-only and the cached Yahoo price history; downloads nothing, writes only
the report. Run from backend/:  uv run python scripts/backtest.py [report-dir]
"""

from __future__ import annotations

import csv
import json
import sqlite3
import statistics
import sys
from bisect import bisect_right
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app import history  # noqa: E402
from app.analysis import common, valuation as V  # noqa: E402
from app.analysis.quality import quality, sector_margins  # noqa: E402
from app.config import settings  # noqa: E402
from app.parser import Announcement, CompanyPage  # noqa: E402

QUARTER_LAG, YEAR_LAG = 60, 120  # days after a period ends before we count its results as public
HORIZONS = (1, 3, 6)  # months
MONTHS = {m: i for i, m in enumerate(["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"], 1)}
TODAY = date(2026, 12, 12)
WILD = 3.0  # returns beyond ±300% are data errors (unrecorded splits), not results

state = {"D": TODAY}
_ttm, _steady = V.ttm_dividends, V.steady_dividends
# The valuation asks for "today" in three places; make it the test date.
V.price_is_old = lambda as_of, today=None: common.price_is_old(as_of, state["D"])
V.ttm_dividends = lambda d, today=None: _ttm(d, state["D"])
V.steady_dividends = lambda d, today=None: _steady(d, state["D"])


def add_months(d: date, n: int) -> date:
    y, m = divmod(d.month - 1 + n, 12)
    y, m = d.year + y, m + 1
    for day in (d.day, 30, 29, 28):
        try:
            return date(y, m, day)
        except ValueError:
            continue
    raise ValueError(d)


def month_end(y: int, m: int) -> date:
    return add_months(date(y, m, 1), 1) - timedelta(days=1)


def second_friday(y: int, m: int) -> date:
    d = date(y, m, 1)
    d += timedelta(days=(4 - d.weekday()) % 7)
    return d + timedelta(days=7)


# ---- rebuilding a page as of a past date ------------------------------------------

def year_end(fy: int, fy_month: int) -> date:
    return month_end(fy, fy_month)


def quarter_end(fy: int, q: int, fy_month: int) -> date:
    end = date(fy, fy_month, 1)
    d = add_months(end, -(4 - q) * 3)
    return month_end(d.year, d.month)


def as_of(snap: dict[str, Any], fund: dict[str, Any] | None, candles: list[dict[str, Any]], days: list[str], D: date) -> CompanyPage | None:
    fy_month = MONTHS.get(snap.get("fiscal_year_end") or "")
    i = bisect_right(days, D.isoformat()) - 1
    if not fy_month or i < 0:
        return None
    c = candles[i]
    year_ago = (D - timedelta(days=365)).isoformat()
    window = [x for x in candles[: i + 1] if x["time"] > year_ago]
    first = window[0] if window else c

    def public_years(table: dict[str, dict[str, Any]]) -> dict[str, dict[str, Any]]:
        out = {}
        for metric, row in table.items():
            out[metric] = {}
            for period, v in row.items():
                p = period.strip()
                if p.isdigit():
                    ok = year_end(int(p), fy_month) + timedelta(days=YEAR_LAG) <= D
                elif (k := common.quarter_key(p)):
                    ok = quarter_end(k[0], k[1], fy_month) + timedelta(days=QUARTER_LAG) <= D
                else:
                    ok = False
                if ok:
                    out[metric][period] = v
        return out

    page = CompanyPage(**{k: v for k, v in snap.items() if not k.startswith("_") and k != "announcements"})
    page.announcements = []
    page.annual = public_years(snap.get("annual") or {})
    page.quarterly = public_years(snap.get("quarterly") or {})
    page.ratios = public_years(snap.get("ratios") or {})
    page.price = c["close"]
    page.as_of = date.fromisoformat(c["time"]).strftime("%a, %b %d, %Y")
    page.pe_ttm = None  # PSX's figure is today's; work it out from the results public then
    page.week52_low = min(x["low"] for x in window) if window else c["low"]
    page.week52_high = max(x["high"] for x in window) if window else c["high"]
    page.change_1y_pct = (c["close"] / first["close"] - 1) * 100 if first["close"] else None
    page.market_cap = c["close"] * page.shares if page.shares else None
    eps, _ = V.ttm_eps(page)
    page.pe_ttm = c["close"] / eps if eps and eps > 0 else None
    return page


def fund_as_of(fund: dict[str, Any] | None, D: date) -> dict[str, Any] | None:
    if not fund:
        return None
    statements = {}
    for period, row in (fund.get("statements") or {}).items():
        y, m = int(period[:4]), int(period[5:7] or 12)
        if month_end(y, m) + timedelta(days=YEAR_LAG) <= D:
            statements[period] = row
    return {**fund, "statements": statements, "dividends": [d for d in fund.get("dividends") or [] if d["date"] < D.isoformat()]}


# ---- data -------------------------------------------------------------------------

def load() -> tuple[dict, dict, dict]:
    con = sqlite3.connect(f"file:{settings.db_path}?mode=ro", uri=True)
    con.row_factory = sqlite3.Row
    snaps = {r["symbol"]: json.loads(r["data"]) for r in con.execute("SELECT symbol, data FROM snapshots")}
    funds = {r["symbol"]: json.loads(r["data"]) for r in con.execute("SELECT symbol, data FROM fundamentals")}
    charts = {}
    for s in snaps:
        row = con.execute("SELECT body FROM page_cache WHERE url = ?", (history.URL.format(symbol=s),)).fetchone()
        if row:
            candles = history.parse_chart(row["body"])
            if len(candles) > 260:
                charts[s] = candles
    con.close()
    return snaps, funds, charts


def _page(d: dict[str, Any]) -> CompanyPage:
    page = CompanyPage(**{k: v for k, v in d.items() if not k.startswith("_")})
    page.announcements = [Announcement(**a) for a in d.get("announcements", [])]
    return page


def restated(snaps: dict[str, dict[str, Any]]) -> dict[str, dict[str, Any]]:
    out = {}
    for s, d in snaps.items():
        p = common.restate_eps(_page(d))
        out[s] = {**d, "annual": p.annual, "quarterly": p.quarterly}
    return out


def price_at(candles: list[dict[str, Any]], days: list[str], d: date) -> dict[str, Any] | None:
    i = bisect_right(days, d.isoformat()) - 1
    return candles[i] if i >= 0 else None


def total_return(candles, days, start: date, end: date) -> float | None:
    a, b = price_at(candles, days, start), price_at(candles, days, end)
    if not a or not b or (end - date.fromisoformat(b["time"])).days > 10:
        return None  # suspended or delisted: no fair result
    pa, pb = a.get("adj") or a["close"], b.get("adj") or b["close"]
    r = pb / pa - 1 if pa else None
    return r if r is not None and -0.95 < r < WILD else None


def features(candles, days, D, p, fund, v, q) -> dict[str, Any]:
    """Things that might tell a good call from a bad one, all known on D."""
    i = bisect_right(days, D.isoformat()) - 1
    past = candles[max(0, i - 260): i + 1]
    closes = [c["close"] for c in past]
    price = closes[-1]

    def back(n):
        return closes[-1 - n] if len(closes) > n else None

    traded = sorted(c["close"] * (c["volume"] or 0) for c in past[-20:])
    dps = V.ttm_dividends((fund or {}).get("dividends") or [], D)
    values = [m["value"] for m in v["methods"]]
    return {
        "health": q["score"], "health_limited": q["limited"],
        "mcap": p.market_cap, "traded": traded[len(traded) // 2] if traded else 0,
        "mom1": price / back(21) - 1 if back(21) else None,
        "mom6": price / back(126) - 1 if back(126) else None,
        "mom12": price / back(250) - 1 if back(250) else None,
        "above200": price / (sum(closes[-200:]) / 200) - 1 if len(closes) >= 200 else None,
        "range_pos": v["range_position_pct"],
        "yield": dps / price if price else None, "payout": dps / v["ttm_eps"] if v["ttm_eps"] and v["ttm_eps"] > 0 else None,
        "n_methods": len(values), "spread": max(values) / min(values) if values and min(values) > 0 else None,
    }


# ---- running it -------------------------------------------------------------------

def run() -> list[dict[str, Any]]:
    raw, funds, charts = load()
    snaps = restated(raw)
    days = {s: [c["time"] for c in cs] for s, cs in charts.items()}
    last = max(d[-1] for d in days.values())
    tests = [second_friday(2025, 12)] + [second_friday(2026, m) for m in range(1, 12)]
    rows = []
    for D in tests:
        state["D"] = D
        pages = {s: p for s in charts if (p := as_of(snaps[s], funds.get(s), charts[s], days[s], D))}
        peer_snaps = {s: {"sector": p.sector, "pe_ttm": p.pe_ttm, "as_of": p.as_of, "ratios": p.ratios} for s, p in pages.items()}
        margins = sector_margins(peer_snaps)
        for s, p in pages.items():
            fund = fund_as_of(funds.get(s), D)
            v = V.valuation(p, peer_snaps, fund, state.get("r", settings.cost_of_equity))
            q = quality(p, fund, margins)
            v = V.with_health(v, q["score"])
            row = {
                "date": D.isoformat(), "symbol": s, "sector": p.sector, "kind": common.company_kind(p.sector),
                "price": p.price, "fair_value": v["fair_value"], "upside_pct": v["upside_pct"], "label": v["label"],
                "confidence": v["confidence"], "stable": v.get("earnings_stable"), "eps_source": v["ttm_eps_source"],
                "methods": {m["name"]: m["value"] for m in v["methods"]},
                "pe": v["pe"], "eps": v["ttm_eps"],
                **features(charts[s], days[s], D, p, fund, v, q),
            }
            for h in HORIZONS:
                end = add_months(D, h)
                row[f"r{h}"] = total_return(charts[s], days[s], D, end) if end.isoformat() <= last else None
            if v["fair_value"]:
                end = price_at(charts[s], days[s], add_months(D, 6))
                row["close6"] = end["close"] if end and add_months(D, 6).isoformat() <= last else None
            rows.append(row)
        print(f"{D}: {len(pages)} companies rebuilt, {sum(r['date'] == D.isoformat() and r['fair_value'] is not None for r in rows)} with a fair value", file=sys.stderr)
    # The market on each date and horizon: the average company we could test.
    for h in HORIZONS:
        by_date = defaultdict(list)
        for r in rows:
            if r[f"r{h}"] is not None:
                by_date[r["date"]].append(r[f"r{h}"])
        for r in rows:
            m = by_date.get(r["date"])
            r[f"m{h}"] = statistics.median(m) if m and len(m) >= 50 else None  # the typical company: a few penny stocks can drag an average
            r[f"x{h}"] = r[f"r{h}"] - r[f"m{h}"] if r[f"r{h}"] is not None and r[f"m{h}"] is not None else None
    return rows


# ---- report -----------------------------------------------------------------------

def rank(values: list[float]) -> list[float]:
    order = sorted(range(len(values)), key=lambda i: values[i])
    out = [0.0] * len(values)
    i = 0
    while i < len(order):
        j = i
        while j + 1 < len(order) and values[order[j + 1]] == values[order[i]]:
            j += 1
        for k in range(i, j + 1):
            out[order[k]] = (i + j) / 2
        i = j + 1
    return out


def spearman(xs: list[float], ys: list[float]) -> float | None:
    if len(xs) < 20:
        return None
    rx, ry = rank(xs), rank(ys)
    mx, my = statistics.fmean(rx), statistics.fmean(ry)
    num = sum((a - mx) * (b - my) for a, b in zip(rx, ry))
    den = (sum((a - mx) ** 2 for a in rx) * sum((b - my) ** 2 for b in ry)) ** 0.5
    return num / den if den else None


def ic(rows, key, h) -> tuple[float | None, int]:
    """Average across dates of the rank correlation between a signal and later market-beating return."""
    by_date = defaultdict(list)
    for r in rows:
        sig = key(r)
        if sig is not None and r[f"x{h}"] is not None:
            by_date[r["date"]].append((sig, r[f"x{h}"]))
    vals = [c for pts in by_date.values() if (c := spearman([a for a, _ in pts], [b for _, b in pts])) is not None]
    return (statistics.fmean(vals) if vals else None), len(vals)


def pc(x: float | None, d=1) -> str:
    return "—" if x is None else f"{x * 100:+.{d}f}%"


def report(rows: list[dict[str, Any]]) -> str:
    out: list[str] = []
    w = out.append
    valued = [r for r in rows if r["upside_pct"] is not None]
    w("# Fair value backtest (private)\n")
    w(f"Test dates: {', '.join(sorted({r['date'] for r in rows}))}.")
    w(f"Company-dates rebuilt: {len(rows)}; with a fair value: {len(valued)}. Label counts: " + ", ".join(f"{k} {v}" for k, v in sorted(_count(rows, 'label').items(), key=lambda kv: -kv[1])) + ".\n")

    w("## 1. Does a bigger discount to fair value lead to better returns?\n")
    w("Each date, companies with a fair value split into 5 equal groups by upside. Return beyond the typical (median) company, averaged across dates.\n")
    w("| Group | " + " | ".join(f"{h}M beyond market" for h in HORIZONS) + " |")
    w("|---|" + "---|" * len(HORIZONS))
    names = ["1 · most undervalued", "2", "3", "4", "5 · most overvalued"]
    groups = {h: defaultdict(list) for h in HORIZONS}
    for d in sorted({r["date"] for r in valued}):
        day = sorted((r for r in valued if r["date"] == d), key=lambda r: -r["upside_pct"])
        for i, r in enumerate(day):
            g = min(4, i * 5 // len(day))
            for h in HORIZONS:
                if r[f"x{h}"] is not None:
                    groups[h][g].append(r[f"x{h}"])
    for g in range(5):
        w(f"| {names[g]} | " + " | ".join(f"{pc(statistics.fmean(groups[h][g]))} (n={len(groups[h][g])})" if groups[h][g] else "—" for h in HORIZONS) + " |")
    w("")
    w("Ranking skill (rank correlation of upside with later market-beating return, averaged over dates; 0 = none, above 0.05 is useful):\n")
    for h in HORIZONS:
        c, n = ic(valued, lambda r: r["upside_pct"], h)
        w(f"- {h} months: **{c:+.3f}** over {n} dates" if c is not None else f"- {h} months: not enough data")
    w("")

    w("## 2. Did prices move towards our fair value? (6 months)\n")
    moved = [r for r in valued if r.get("close6")]
    toward = [((r["close6"] - r["price"]) * (r["fair_value"] - r["price"]) > 0) for r in moved if abs(r["fair_value"] / r["price"] - 1) > 0.05]
    closed = [(r["close6"] - r["price"]) / (r["fair_value"] - r["price"]) for r in moved if abs(r["fair_value"] / r["price"] - 1) > 0.05]
    if toward:
        w(f"- Moved towards fair value: **{sum(toward)} of {len(toward)} ({sum(toward) / len(toward):.0%})**. Price only, before dividends.")
        w(f"- Median share of the gap closed: {statistics.median(closed):.0%} (negative means it moved away).\n")
    else:
        w("- Not enough 6-month results yet.\n")

    w("## 3. Our labels: right or wrong?\n")
    w("Undervalued is right if it beat the typical (median) company; Overvalued is right if it lagged it.\n")
    w("| Call | Horizon | Right | Its return (avg) | Market (avg) | Beyond market (avg / median) |")
    w("|---|---|---|---|---|---|")
    for label in ("Undervalued", "Overvalued"):
        for h in HORIZONS:
            xs = [r for r in rows if r["label"] == label and r[f"x{h}"] is not None]
            if not xs:
                continue
            right = sum((r[f"x{h}"] > 0) == (label == "Undervalued") for r in xs)
            w(f"| {label} | {h}M | {right}/{len(xs)} ({right / len(xs):.0%}) | {pc(statistics.fmean(r[f'r{h}'] for r in xs))} | {pc(statistics.fmean(r[f'm{h}'] for r in xs))} | {pc(statistics.fmean(r[f'x{h}'] for r in xs))} / {pc(statistics.median(r[f'x{h}'] for r in xs))} |")
    w("")
    for h in HORIZONS:
        u = [r[f"r{h}"] for r in rows if r["label"] == "Undervalued" and r[f"r{h}"] is not None]
        a = [r[f"r{h}"] for r in rows if r[f"r{h}"] is not None]
        if u and a:
            w(f"- What if, {h}M: buying every Undervalued call averaged {pc(statistics.fmean(u))}; buying every company averaged {pc(statistics.fmean(a))}.")
    w("")

    w("## 4. By confidence (Undervalued calls beating the market / Overvalued lagging, 6M then 3M)\n")
    w("| Confidence | Call | 3M right | 6M right | 6M beyond market |")
    w("|---|---|---|---|---|")
    for conf in ("High", "Medium", "Low"):
        for label in ("Undervalued", "Overvalued"):
            cells = []
            for h in (3, 6):
                xs = [r for r in rows if r["label"] == label and r["confidence"] == conf and r[f"x{h}"] is not None]
                right = sum((r[f"x{h}"] > 0) == (label == "Undervalued") for r in xs)
                cells.append(f"{right}/{len(xs)} ({right / len(xs):.0%})" if xs else "—")
            xs6 = [r[f"x6"] for r in rows if r["label"] == label and r["confidence"] == conf and r["x6"] is not None]
            w(f"| {conf} | {label} | {cells[0]} | {cells[1]} | {pc(statistics.fmean(xs6)) if xs6 else '—'} |")
    w("")

    w("## 5. Which valuation method predicts best? (ranking skill, per method on its own)\n")
    w("| Method | 1M | 3M | 6M |")
    w("|---|---|---|---|")
    method_names = sorted({m for r in valued for m in r["methods"]})
    for m in method_names + ["Fair value (median of methods)"]:
        cells = []
        for h in HORIZONS:
            key = (lambda r: r["upside_pct"]) if m.startswith("Fair value") else (lambda r, m=m: (r["methods"][m] / r["price"] - 1) if m in r["methods"] else None)
            c, n = ic(valued, key, h)
            cells.append(f"{c:+.3f}" if c is not None else "—")
        w(f"| {m} | " + " | ".join(cells) + " |")
    w("")
    w("By kind of company (ranking skill of fair value, 3M / 6M):\n")
    for kind in ("business", "bank", "financial"):
        sub = [r for r in valued if r["kind"] == kind]
        c3, _ = ic(sub, lambda r: r["upside_pct"], 3)
        c6, _ = ic(sub, lambda r: r["upside_pct"], 6)
        w(f"- {kind}: {len(sub)} company-dates, 3M {c3:+.3f}" if c3 is not None else f"- {kind}: {len(sub)} company-dates, too few", )
        if c6 is not None:
            out[-1] += f", 6M {c6:+.3f}"
    for stable in (True, False):
        sub = [r for r in valued if r["stable"] is stable]
        c6, _ = ic(sub, lambda r: r["upside_pct"], 6)
        w(f"- earnings {'stable' if stable else 'unstable'}: {len(sub)} company-dates, 6M {c6:+.3f}" if c6 is not None else f"- earnings {'stable' if stable else 'unstable'}: too few")
    w("")

    w("## 6. By test date (6M, Undervalued minus Overvalued, beyond market)\n")
    w("| Date | Undervalued | Overvalued | Spread | Market 6M |")
    w("|---|---|---|---|---|")
    for d in sorted({r["date"] for r in rows}):
        u = [r["x6"] for r in rows if r["date"] == d and r["label"] == "Undervalued" and r["x6"] is not None]
        o = [r["x6"] for r in rows if r["date"] == d and r["label"] == "Overvalued" and r["x6"] is not None]
        m = next((r["m6"] for r in rows if r["date"] == d and r["m6"] is not None), None)
        if u and o:
            w(f"| {d} | {pc(statistics.fmean(u))} | {pc(statistics.fmean(o))} | {pc(statistics.fmean(u) - statistics.fmean(o))} | {pc(m)} |")
        else:
            u3 = [r["x3"] for r in rows if r["date"] == d and r["label"] == "Undervalued" and r["x3"] is not None]
            w(f"| {d} | 6M not reached" + (f" (3M: {pc(statistics.fmean(u3))})" if u3 else "") + " | | | |")
    w("")

    w("## 7. By sector (6M, Undervalued calls beyond market, sectors with 10+ calls)\n")
    w("| Sector | Calls | Right | Beyond market (avg) |")
    w("|---|---|---|---|")
    sect = defaultdict(list)
    for r in rows:
        if r["label"] == "Undervalued" and r["x6"] is not None:
            sect[r["sector"]].append(r["x6"])
    for s, xs in sorted(sect.items(), key=lambda kv: -statistics.fmean(kv[1])):
        if len(xs) >= 10:
            w(f"| {s.title()} | {len(xs)} | {sum(x > 0 for x in xs)}/{len(xs)} | {pc(statistics.fmean(xs))} |")
    w("")

    w("## 8. Biggest misses (6M)\n")
    w("Undervalued calls that did worst:\n")
    for r in sorted((r for r in rows if r["label"] == "Undervalued" and r["x6"] is not None), key=lambda r: r["x6"])[:10]:
        w(f"- {r['date']} {r['symbol']}: price {r['price']:.2f}, fair value {r['fair_value']:.2f} ({r['upside_pct']:+.0f}%, {r['confidence']}), then {pc(r['r6'], 0)} vs market {pc(r['m6'], 0)}. EPS: {r['eps_source']}.")
    w("\nOvervalued calls that did best:\n")
    for r in sorted((r for r in rows if r["label"] == "Overvalued" and r["x6"] is not None), key=lambda r: -r["x6"])[:10]:
        w(f"- {r['date']} {r['symbol']}: price {r['price']:.2f}, fair value {r['fair_value']:.2f} ({r['upside_pct']:+.0f}%, {r['confidence']}), then {pc(r['r6'], 0)} vs market {pc(r['m6'], 0)}. EPS: {r['eps_source']}.")
    w("")

    w("## Limits\n")
    w("- Companies that have since delisted aren't in our data (survivorship bias: results look a little better than reality).")
    w("- Share counts, sectors and fiscal year-ends are today's. Companies with no fiscal year-end on record, or no Yahoo history, are left out.")
    w(f"- A quarter counts as public {QUARTER_LAG} days after it ends, a year {YEAR_LAG} days after; PSX's own P/E isn't used, as it is today's.")
    w("- PSX pages show only 4 years and 4 quarters, so earlier dates have fewer results to work with.")
    w("- Returns include dividends (Yahoo's adjusted close). The market is the typical (median) company tested.")
    w(f"- Returns beyond ±{WILD:.0%} are dropped as data errors. Twelve dates is a small sample.")
    return "\n".join(out)


def _count(rows, key):
    c = defaultdict(int)
    for r in rows:
        c[r[key]] += 1
    return c


if __name__ == "__main__":
    folder = Path(sys.argv[1] if len(sys.argv) > 1 else ".")
    rows = run()
    text = report(rows)
    (folder / "backtest.md").write_text(text)
    with (folder / "backtest.csv").open("w", newline="") as f:
        cols = ["date", "symbol", "sector", "kind", "price", "fair_value", "upside_pct", "label", "confidence", "stable", "eps_source"] + [f"{p}{h}" for h in HORIZONS for p in "rmx"]
        wr = csv.DictWriter(f, cols, extrasaction="ignore")
        wr.writeheader()
        wr.writerows(rows)
    print(text)

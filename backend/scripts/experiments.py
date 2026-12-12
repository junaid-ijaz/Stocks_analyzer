"""Private: try versions of the fair value formula on past dates and score each one.

Tuned on early dates ("learn") and checked on later ones ("check"), so a version that only
fits the past by luck shows up as a drop between the two. Run from backend/:
    uv run python scripts/experiments.py
"""

from __future__ import annotations

import statistics as st
import sys
from collections import defaultdict
from pathlib import Path
from typing import Any, Callable

sys.path.insert(0, str(Path(__file__).resolve().parent))
import backtest as B  # noqa: E402

LEARN = {"2025-12-12", "2026-01-09", "2026-02-13", "2026-03-13"}  # 3M and 6M results both known
# Every other date is "check": Apr-Aug at 3 months, Apr-May at 6 months.


def benchmarks(rows: list[dict[str, Any]]) -> None:
    """The typical company (median) on each date and horizon: fairer than an average a few penny stocks can drag."""
    for h in B.HORIZONS:
        by = defaultdict(list)
        for r in rows:
            if r[f"r{h}"] is not None:
                by[r["date"]].append(r[f"r{h}"])
        for r in rows:
            v = by.get(r["date"])
            r[f"med{h}"] = st.median(v) if v and len(v) >= 50 else None
            r[f"e{h}"] = r[f"r{h}"] - r[f"med{h}"] if r[f"r{h}"] is not None and r[f"med{h}"] is not None else None


def score(rows: list[dict[str, Any]], dates: Callable[[str], bool]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for h in (3, 6):
        u = [r[f"e{h}"] for r in rows if dates(r["date"]) and r["label"] == "Undervalued" and r[f"e{h}"] is not None]
        o = [r[f"e{h}"] for r in rows if dates(r["date"]) and r["label"] == "Overvalued" and r[f"e{h}"] is not None]
        val = [r for r in rows if dates(r["date"]) and r["upside_pct"] is not None]
        out[h] = {
            "u_n": len(u), "u_hit": sum(x > 0 for x in u) / len(u) if u else None, "u_med": st.median(u) if u else None, "u_mean": st.fmean(u) if u else None,
            "o_n": len(o), "o_hit": sum(x < 0 for x in o) / len(o) if o else None, "o_med": st.median(o) if o else None,
            "ic": B.ic([{**r, f"x{h}": r[f"e{h}"]} for r in val], lambda r: r["upside_pct"], h)[0],
        }
    return out


def line(name: str, s: dict[str, Any]) -> str:
    def f(x, pct=True):
        return "  —  " if x is None else (f"{x * 100:+5.1f}" if pct else f"{x:+.3f}")
    parts = []
    for h in (3, 6):
        d = s[h]
        parts.append(f"{h}M U {d['u_n']:3d} hit {d['u_hit'] or 0:4.0%} med {f(d['u_med'])} · O hit {d['o_hit'] or 0:4.0%} · IC {f(d['ic'], False)}")
    return f"{name:44s} | " + " | ".join(parts)


def relabel(rows, fair: Callable[[dict], float | None], under=20.0, over=-15.0, gate: Callable[[dict], bool] = lambda r: True, cap: float | None = None):
    """Recompute fair value and label from the method values already worked out."""
    out = []
    for r in rows:
        r = dict(r)
        if r["methods"] and r["price"]:
            fv = fair(r)
            r["fair_value"] = fv
            r["upside_pct"] = (fv / r["price"] - 1) * 100 if fv else None
            up = r["upside_pct"]
            if up is None:
                r["label"] = "Not enough data"
            elif cap is not None and up > cap:
                r["label"] = "Check the data"
            elif up >= under and gate(r):
                r["label"] = "Undervalued"
            elif up >= under:
                r["label"] = "Fairly valued"
            elif up <= over:
                r["label"] = "Overvalued"
            else:
                r["label"] = "Fairly valued"
        out.append(r)
    return out


def median_of(names=None, drop=()):
    def f(r):
        v = [x for k, x in r["methods"].items() if (names is None or k in names) and k not in drop and x and x > 0]
        return st.median(v) if v else None
    return f


def mean_of(drop=()):
    def f(r):
        v = [x for k, x in r["methods"].items() if k not in drop and x and x > 0]
        return st.fmean(v) if v else None
    return f


def geo_of(drop=()):
    def f(r):
        v = [x for k, x in r["methods"].items() if k not in drop and x and x > 0]
        return st.geometric_mean(v) if v else None
    return f


def weighted(w: dict[str, float]):
    def f(r):
        v = [(x, w.get(k, 1.0)) for k, x in r["methods"].items() if x and x > 0 and w.get(k, 1.0) > 0]
        return sum(x * a for x, a in v) / sum(a for _, a in v) if v else None
    return f


_growth = B.V.growth_estimate


def rerun(r=None, terminal=None, max_growth=None, blend=None, always_normal=False):
    """Run the whole history again with different core assumptions."""
    saved = (B.settings.terminal_growth, B.settings.max_growth)
    B.state["r"] = r or B.settings.cost_of_equity
    if terminal is not None:
        B.settings.terminal_growth = terminal
    if max_growth is not None:
        B.settings.max_growth = max_growth
    if blend is not None:  # how much of past growth we believe carries on (today: half)
        def growth(page, blend=blend):
            g = B.common.recent_growth(B.common.year_series(page.annual, "EPS")) or B.common.recent_growth(B.common.year_series(page.annual, "Sales"))
            if g is None:
                return B.settings.terminal_growth, "long-run"
            return B.common.clamp(blend * g["rate"] + (1 - blend) * B.settings.terminal_growth, 0.0, B.settings.max_growth), "blend"
        B.V.growth_estimate = growth
    try:
        rows = B.run()
    finally:
        B.settings.terminal_growth, B.settings.max_growth = saved
        B.V.growth_estimate = _growth
        B.state.pop("r", None)
    benchmarks(rows)
    return rows


def sweep():
    learn, check = (lambda d: d in LEARN), (lambda d: d not in LEARN)
    for name, kw in {
        "today: r 17%, long-run 5%, max 20%, blend 50%": {},
        "required return 15%": {"r": 0.15}, "required return 20%": {"r": 0.20},
        "long-run growth 3%": {"terminal": 0.03}, "long-run growth 7%": {"terminal": 0.07},
        "max growth 10%": {"max_growth": 0.10}, "max growth 30%": {"max_growth": 0.30},
        "trust past growth 25%": {"blend": 0.25}, "trust past growth 0% (long-run only)": {"blend": 0.0}, "trust past growth 75%": {"blend": 0.75},
    }.items():
        rows = rerun(**kw)
        print("LEARN " + line(name, score(rows, learn)))
        print("CHECK " + line("", score(rows, check)))


if __name__ == "__main__" and sys.argv[1:] == ["sweep"]:
    sweep()
elif __name__ == "__main__":
    rows = B.run()
    benchmarks(rows)
    learn, check = (lambda d: d in LEARN), (lambda d: d not in LEARN)
    print("Undervalued: hit = share that beat the typical company; med = their median return beyond it. O hit = Overvalued that lagged.")
    trials = {
        "today's formula": rows,
        "median, no book value": relabel(rows, median_of(drop=("Book value and ROE",))),
        "median, no relative P/E": relabel(rows, median_of(drop=("Relative P/E",))),
        "mean of methods": relabel(rows, mean_of()),
        "geometric mean": relabel(rows, geo_of()),
        "weights: dividends×2, earnings power×2, book×0.5": relabel(rows, weighted({"Dividends (DDM)": 2, "Earnings power (no growth)": 2, "Book value and ROE": 0.5})),
        "Undervalued from +30%": relabel(rows, median_of(), under=30),
        "Undervalued from +40%": relabel(rows, median_of(), under=40),
        "cap: above +100% = check the data": relabel(rows, median_of(), cap=100),
        "cap: above +150% = check the data": relabel(rows, median_of(), cap=150),
        "health 45+ to be Undervalued": relabel(rows, median_of(), gate=lambda r: (r["health"] or 0) >= 45),
        "health 55+ to be Undervalued": relabel(rows, median_of(), gate=lambda r: (r["health"] or 0) >= 55),
        "2+ methods to be Undervalued": relabel(rows, median_of(), gate=lambda r: r["n_methods"] >= 2),
        "traded Rs 1m+/day to be Undervalued": relabel(rows, median_of(), gate=lambda r: r["traded"] >= 1e6),
    }
    for name, rs in trials.items():
        print("LEARN " + line(name, score(rs, learn)))
        print("CHECK " + line("", score(rs, check)))

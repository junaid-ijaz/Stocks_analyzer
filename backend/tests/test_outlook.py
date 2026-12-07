import json
from datetime import date, datetime, timedelta

import pytest

from app import fundamentals
from app.analysis import outlook as o
from app.analysis import technical as t
from app.analysis.common import PKT, pct_change, price_is_old, restate_eps
from app.analysis.dividends import _by_year, _sustainability
from app.analysis.plan import plan, review_price
from app.analysis.quality import key_ratios, quality
from app.analysis.valuation import earnings_dcf, justified_book, steady_dividends, ttm_dividends, valuation
from app.config import settings
from app.parser import CompanyPage


def company(eps=(10, 11, 12, 13), sector="CEMENT", **kw):
    years = [str(2023 + i) for i in range(len(eps))]
    d = dict(
        symbol="X", sector=sector, price=100.0, pe_ttm=100 / eps[-1] if eps and eps[-1] > 0 else None, shares=1e6,
        volume=1e6, fiscal_year_end="June",
        annual={"EPS": dict(zip(years, eps)), "Profit after Taxation": {y: e * 1000 for y, e in zip(years, eps)}},
    )
    return CompanyPage(**{**d, **kw})


def fund(dividends=(), **latest):
    row = {"net_income": 13e6, "equity": 65e6, "assets": 130e6, "debt": 13e6, "ebit": 20e6, "interest": -4e6, "ocf": 15e6, "fcf": 10e6, **latest}
    return {"statements": {f"{y}-06": dict(row) for y in (2023, 2024, 2025, 2026)}, "dividends": list(dividends), "history_from": "2021-12-06"}


def steady(amount=6):
    y = date.today().year
    return [{"date": f"{n}-01-05", "amount": amount} for n in range(y - 4, y)] + [{"date": (date.today() - timedelta(days=30)).isoformat(), "amount": amount}]


# --- EPS ---

def test_eps_growth_undefined_from_zero_or_loss():
    assert pct_change(12, 10) == pytest.approx(20)
    assert pct_change(5, 0) is None and pct_change(5, -2) is None and pct_change(None, 3) is None


def test_eps_restated_after_split():
    p = company(eps=(40, 42, 9, 10))
    p.annual["Profit after Taxation"] = {"2023": 8000, "2024": 8400, "2025": 9000, "2026": 10000}  # 5-for-1 in 2025
    restate_eps(p)
    assert p.annual["EPS"] == {"2023": 8.0, "2024": 8.4, "2025": 9, "2026": 10}
    assert p.eps_restated == ["2023", "2024"]
    restate_eps(p)
    assert p.annual["EPS"]["2023"] == 8.0  # doing it twice changes nothing


def test_eps_left_alone_without_split():
    p = restate_eps(company())
    assert p.eps_restated == []


# --- valuation models ---

def test_pe_target():
    assert o.pe_target(5, 8) == 40
    assert o.pe_target(-5, 8) is None and o.pe_target(5, None) is None and o.pe_target(0, 8) is None


def test_dcf_matches_closed_form():
    # Growing at the long-run rate throughout is a plain Gordon model.
    r, g = settings.cost_of_equity, settings.terminal_growth
    assert earnings_dcf(10, g) == pytest.approx(10 * (1 + g) / (r - g))


def test_book_value_equals_book_when_roe_is_required_return():
    assert justified_book(50, settings.cost_of_equity) == pytest.approx(50)


def test_bank_uses_book_not_cash_flow():
    v = valuation(company(sector="COMMERCIAL BANKS"), {}, fund())
    names = {m["name"] for m in v["methods"]}
    assert "Book value and ROE" in names and not names & {"Cash flow (DCF)", "Earnings DCF (5 years)"}


def test_business_uses_cash_flow_only_when_steady():
    names = lambda f: {m["name"] for m in valuation(company(), {}, f)["methods"]}
    assert "Cash flow (DCF)" in names(fund())
    assert "Cash flow (DCF)" not in names(fund(fcf=-1.0))
    assert "Cash flow (DCF)" not in names(None)


def test_dividend_model_needs_steady_dividends():
    v = valuation(company(), {}, fund(steady()))
    assert "Dividends (DDM)" in {m["name"] for m in v["methods"]}
    assert "Dividends (DDM)" in {m["name"] for m in valuation(company(), {}, fund(steady(1)))["skipped"]}  # payout too low
    assert not steady_dividends([])


def test_no_value_for_losses_or_old_prices():
    v = valuation(company(eps=(1, 1, -2, -3)), {}, fund())
    assert v["fair_value"] is None and v["label"] == "Loss-making"
    v = valuation(company(as_of="Wed, Feb 15, 2023 4:49 PM"), {}, fund())
    assert v["fair_value"] is None and v["label"] == "Not enough data"


# --- buying price, targets, returns ---

def make_plan(price=100.0, fv=100.0, score=75, conf="High", items=(), overall="Low", trend=None, rsi=50, support=(), pct=100, sus=None, news=(), label="Fairly valued"):
    v = {"fair_value": fv, "confidence": conf, "confidence_reason": "", "label": label}
    q = {"score": score, "grade": "Strong", "strengths": []}
    tech = {"available": True, "trend": trend, "rsi": rsi, "support": list(support)}
    return plan(company(price=price), v, q, {"sustainability": sus}, {"items": list(items), "overall": overall}, tech, {"pct": pct, "missing": ["Balance sheet"]}, list(news))


def warn(level, title):
    return {"level": level, "title": title, "why": "Because."}


def test_discount_adds_up_and_is_explained():
    r = make_plan(score=50, conf="Low", items=[warn("High", "Heavy debt")], trend="Negative", pct=70)
    assert r["raw_margin"] == r["base_margin"] + sum(f["points"] for f in r["factors"]) == 25 + 3 + 7 + 5 + 3 + 3
    assert all(f["why"] for f in r["factors"])
    assert r["strategies"][1]["price"] == pytest.approx(100 * (1 - r["margin"] / 100))


def test_good_company_is_bought_higher_and_held_longer():
    good = make_plan(score=85, trend="Positive", sus={"level": "Good", "why": "x"})
    bad = make_plan(score=50, conf="Low", items=[warn("Medium", "Past losses")], trend="Negative")
    assert good["margin"] == 12 and bad["margin"] > good["margin"]  # 12 is also the floor
    assert good["strategies"][1]["price"] > bad["strategies"][1]["price"] and good["sell"]["rest"] > bad["sell"]["rest"]


def test_discount_has_limits():
    r = make_plan(score=46, conf="Low", overall="High", items=[warn("High", f"W{i}") for i in range(6)])
    assert r["raw_margin"] > 50 and r["margin"] == 50


def test_a_high_price_does_not_lower_the_buying_price():
    a, b = make_plan(), make_plan(price=300, items=[warn("Medium", "Expensive price")])
    assert a["strategies"] == b["strategies"] and b["action"] == "Expensive"


@pytest.mark.parametrize("price,action", [(60, "Buy"), (85, "Almost"), (95, "Wait"), (110, "Expensive")])
def test_action(price, action):
    assert make_plan(price=price)["action"] == action  # buying price 82, aggressive 89


def test_dealbreakers_have_no_buying_price():
    for r in (make_plan(price=10, items=[warn("High", "Negative equity")], overall="High"), make_plan(price=10, score=30, overall="High"), make_plan(fv=None, label="Loss-making")):
        assert r["action"] == "Avoid" and r["strategies"] == [] and r["review"] is None
    assert make_plan(fv=None)["action"] == "No price"


def test_review_price_under_support():
    assert review_price(100, [90, 85])[0] == pytest.approx(87.3)
    assert review_price(100, [99.9])[0] == 95 and review_price(100, [50])[0] == 80
    assert review_price(100, [])[0] == 85 and review_price(100, [120])[0] == 85


def test_only_recent_non_results_news_counts():
    def n(day, title="Fire at plant", kind="Risk", s="negative"):
        return {"date": day.strftime("%b %d, %Y"), "title": title, "category": "", "url": None, "event_type": kind, "sentiment": s, "impact": "high"}
    today, old = datetime.now(), datetime.now() - timedelta(days=300)
    points = lambda *news: next(f["points"] for f in make_plan(news=news)["factors"] if f["name"] == "Recent news")
    assert points(n(today)) == 3 and points(n(old)) == 0 and points(n(today, "Financial Results", "Earnings")) == 0
    assert points(n(today, "Credit of cash dividend", "Corporate action", "positive")) == 0


def test_total_return():
    assert o.total_return_pct(200, 250, 10) == pytest.approx(30)
    assert o.total_return_pct(200, 150) == pytest.approx(-25)
    assert o.total_return_pct(0, 150) is None


def test_targets_ordered_and_reproducible():
    p = company()
    r = o.targets(p, {"fair_value": 120, "growth_used": 0.05}, 5.0)
    bear, base, bull = (s["price"] for s in r["scenarios"])
    assert base == pytest.approx(126) and bear < base < bull
    assert r["scenarios"][1]["total_return_pct"] == pytest.approx(31)
    assert o.targets(p, {"fair_value": None, "growth_used": 0.05}, None) is None


# --- dividends ---

def test_dividends():
    today = date(2026, 12, 7)
    d = [{"date": "2025-11-01", "amount": 3}, {"date": "2026-03-01", "amount": 4}, {"date": "2026-11-01", "amount": 5}]
    assert ttm_dividends(d, today) == 9
    rows = _by_year(d, "2021-12-06", 2026)
    assert [r["year"] for r in rows] == [2022, 2023, 2024, 2025, 2026]
    assert rows[0]["amount"] == 0 and rows[-1] == {"year": 2026, "amount": 9, "partial": True, "payments": [{"date": "2026-03-01", "amount": 4}, {"date": "2026-11-01", "amount": 5}]}


def test_sustainability():
    assert _sustainability(5, 10, False)["level"] == "Good"
    assert _sustainability(12, 10, False)["level"] == "Weak"
    assert _sustainability(5, -1, False)["level"] == "Weak"
    assert _sustainability(5, 10, True) is None and _sustainability(None, 10, False) is None


# --- health ---

def test_missing_data_is_not_zero():
    f = fund()
    for row in f["statements"].values():
        del row["debt"], row["ocf"]
    k = key_ratios(company(), f)
    assert k["debt_to_equity"] is None and k["cash_conversion"] is None and k["roe_pct"] == pytest.approx(20)
    q = quality(company(), f)
    assert "cash_flow" in q["missing"] and q["score"] is not None


def test_bank_not_judged_on_debt_or_cash():
    q = quality(company(sector="COMMERCIAL BANKS"), fund(debt=9e9, ocf=-5e9))
    assert q["not_applicable"] == ["cash_flow"] and q["ratios"]["debt_to_equity"] is None
    assert not any("debt" in r.lower() or "cash" in r.lower() for r in q["risks"])


def test_negative_equity():
    q = quality(company(), fund(equity=-1e6))
    assert q["ratios"]["roe_pct"] is None and any("negative equity" in r for r in q["risks"])


def test_outdated_statements_ignored():
    f = fund()
    f["statements"] = {"2024-06": f["statements"]["2024-06"]}
    assert fundamentals.usable_years(company(), f) == []


def test_statement_parsing():
    body = json.dumps({"timeseries": {"result": [
        {"meta": {"type": ["annualTotalDebt"]}, "annualTotalDebt": [None, {"asOfDate": "2026-06-30", "currencyCode": "PKR", "reportedValue": {"raw": 5}}, {"asOfDate": "2025-06-30", "currencyCode": "USD", "reportedValue": {"raw": 9}}]},
        {"meta": {"type": ["annualEBIT"]}},
    ]}})
    assert fundamentals.parse_statements(body) == {"2026-06": {"debt": 5.0}}


# --- technical ---

def candles(closes, end=date(2026, 12, 4)):
    n = len(closes)
    return [{"time": (end - timedelta(days=n - 1 - i)).isoformat(), "open": c, "high": c + 1, "low": c - 1, "close": c, "volume": 100, "adj": c} for i, c in enumerate(closes)]


def test_rsi_and_average():
    assert t.rsi(list(range(1, 60))) == 100
    assert t.rsi([10.0] * 60) == 50
    assert t.rsi([1, 2, 3]) is None
    assert t.sma([1, 2, 3, 4], 2) == 3.5 and t.sma([1], 2) is None


def test_rising_price_is_positive():
    r = t.technical({"source": "Yahoo Finance", "candles": candles([100 + i * 0.2 for i in range(300)])}, date(2026, 12, 6))
    assert r["trend"] == "Positive" and r["sma50"] > r["sma200"]


def test_unadjusted_split_discarded():
    c = candles([500.0] * 100 + [100.0] * 70)
    assert len(t.trusted(c)) == 70
    by = {p["period"]: p["price_pct"] for p in t.performance(t.trusted(c))}
    assert by["1M"] == 0 and by["6M"] is None  # rather than -80%


def test_old_or_recorded_prices_give_no_trend():
    assert not t.technical({"source": "Yahoo Finance", "candles": candles([1.0] * 90, date(2026, 1, 1))}, date(2026, 12, 6))["available"]
    assert not t.technical({"source": "recorded", "candles": candles([1.0] * 90)}, date(2026, 12, 6))["available"]


# --- price status and verdict ---

def test_price_status():
    p = company(as_of="Fri, Dec 4, 2026 11:00 AM")
    assert o.price_status(p, datetime(2026, 12, 4, 11, 5, tzinfo=PKT))["kind"] == "delayed"
    assert o.price_status(p, datetime(2026, 12, 6, 11, 5, tzinfo=PKT))["kind"] == "close"
    assert price_is_old("Wed, Feb 15, 2023", date(2026, 12, 6))


FULL = {"pct": 100, "missing": []}


def call(up, score, risk, conf="High", label="Undervalued"):
    v = {"upside_pct": up, "fair_value": 100 + up if up is not None else None, "confidence": conf, "confidence_reason": "", "label": label}
    return o.verdict(company(), v, {"score": score, "grade": "Strong"}, {"overall": risk, "items": []}, {"trend": None}, FULL)["label"]


def test_verdict_needs_more_than_a_low_price():
    assert call(40, 80, "Low") == "Attractive"
    assert call(40, 50, "Low") == "Potentially Undervalued"
    assert call(40, 80, "High") == "Potentially Undervalued"
    assert call(40, 80, "Low", conf="Low") == "Potentially Undervalued"
    assert call(40, 30, "High") == "Avoid / High Risk"
    assert call(0, 80, "Low") == "Fairly Valued"
    assert call(-30, 80, "Low") == "Potentially Overvalued"
    assert call(None, 80, "Low", label="Loss-making") == "Avoid / High Risk"
    assert call(None, None, None, label="Not enough data") == "Insufficient Data"


def test_attractive_needs_the_data():
    v = {"upside_pct": 40, "fair_value": 140, "confidence": "High", "confidence_reason": "", "label": "Undervalued"}
    r = o.verdict(company(), v, {"score": 80, "grade": "Strong"}, {"overall": "Low", "items": []}, {"trend": None}, {"pct": 71, "missing": ["Balance sheet"]})
    assert r["label"] == "Potentially Undervalued" and r["confidence"] == "Medium" and "balance sheet" in r["confidence_reason"]


def test_split_repair():
    from app.history import repair_splits
    flip = [500.0, 510.0, 100.0, 101.0, 505.0, 500.0, 99.0, 100.0]  # Yahoo flips between adjusted and not
    assert max(c["close"] for c in repair_splits(candles(flip), [5.0])) < 110
    crash = [500.0, 510.0, 100.0]
    assert [c["close"] for c in repair_splits(candles(crash), [])] == crash  # no split listed: left alone


def test_each_user_has_their_own_required_return():
    fv = lambda **k: valuation(company(), {}, fund(), **k)["fair_value"]
    assert fv(r=0.12) > fv() > fv(r=0.25)
    assert fv() == fv(r=settings.cost_of_equity)


@pytest.mark.parametrize("cookie,expected", [("12.5", 0.125), (None, None), ("abc", None), ("5", None), ("nan", None), ("99", None)])
def test_required_return_cookie(cookie, expected):
    from app.main import required_return
    assert required_return(cookie) == (expected or settings.cost_of_equity)


def test_latest_year_counts_most():
    from app.analysis.common import recent_growth
    # GVGL: rose from a weak 2023, then fell 9%.
    g = recent_growth([(2023, 3.44), (2024, 5.99), (2025, 7.23), (2026, 6.57)])
    assert g["latest"] == pytest.approx(-0.0913, abs=1e-3)
    assert g["rate"] == pytest.approx(0.6 * g["latest"] + 0.4 * g["before"]) and g["rate"] < 0.15
    assert recent_growth([(2024, 1.0), (2025, 1.0), (2026, 9.0)])["rate"] == pytest.approx(0.3)  # a jump is capped at 50%
    assert recent_growth([(2025, 5.0)]) is None and recent_growth([(2025, 5.0), (2026, -1.0)]) is None
    assert recent_growth([(2024, 4.0), (2025, -1.0), (2026, 5.0)])["latest"] is None


def test_score_capped_without_debt_and_cash_data():
    strong = company(eps=(10, 12, 15, 19), ratios={"Net Profit Margin (%)": {"2026": 40}})
    full, bare = quality(strong, fund()), quality(strong)
    assert full["score"] > 70 and not full["limited"]
    assert bare["score"] == 69 and bare["limited"] and bare["grade"] == "Average"
    assert quality(company(eps=(10, 5, 2, 1)))["score"] < 69  # a cap, not a floor
    assert quality(company(sector="COMMERCIAL BANKS"))["limited"] and not quality(company(sector="COMMERCIAL BANKS"), fund())["limited"]


def test_dividend_months():
    from app.analysis.dividends import _months
    paid = [{"date": f"{y}-10-{d}", "amount": 2} for y, d in ((2022, "14"), (2023, "17"), (2024, "16"), (2025, "21"), (2026, "08"))]
    paid.append({"date": "2024-03-08", "amount": 1})  # one-off
    rows = _months(paid, "2021-12-06", date(2026, 12, 7))
    assert [r["month"] for r in rows if r["usual"]] == [10]
    assert rows[9] == {"month": 10, "times": 5, "chances": 5, "usual": True}
    assert rows[2]["times"] == 1 and rows[2]["chances"] == 5
    assert _months([], "2021-12-06", date(2026, 12, 7)) == []


@pytest.mark.parametrize("title,bad", [
    ("Disclosure of Interest by a Director", False), ("Mandatory Shariah Disclosures", False), ("NOTICES OF BOOK CLOSURE FOR THE ENTITLEMENT", False),
    ("Notice of Closure of Share Transfer Books", False), ("Closure of plant", True), ("Plant shutdown", True), ("Fire at warehouse", True), ("Suspension of operations", True),
])
def test_routine_filings_are_not_bad_news(title, bad):
    from app.analysis.news import rule_analysis
    from app.parser import Announcement
    assert (rule_analysis(Announcement("Dec 1, 2026", title, ""), None)["sentiment"] == "negative") == bad

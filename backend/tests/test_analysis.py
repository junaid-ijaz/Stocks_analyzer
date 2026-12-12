from pathlib import Path

import pytest

from app.analysis.news import rule_analysis
from app.analysis.quality import quality
from app.analysis.valuation import earnings_dcf, ttm_eps, valuation, with_health
from app.parser import Announcement, CompanyPage, parse_company, parse_index, parse_number

FIXTURES = Path(__file__).parent / "fixtures"


@pytest.fixture(scope="module")
def ogdc() -> CompanyPage:
    return parse_company("OGDC", (FIXTURES / "company_OGDC.html").read_text())


def test_parse_number():
    assert parse_number("1,431,214") == 1431214
    assert parse_number("(18.71)") == -18.71
    assert parse_number("Rs.306.85") == 306.85
    assert parse_number("13.37%") == 13.37
    assert parse_number("-") is None


def test_parse_company(ogdc):
    assert ogdc.name == "Oil & Gas Development Company Limited"
    assert ogdc.sector == "OIL & GAS EXPLORATION COMPANIES"
    assert ogdc.price == 306.85
    assert ogdc.change == 0.51 and ogdc.change_pct == 0.17
    assert (ogdc.week52_low, ogdc.week52_high) == (250.0, 352.0)
    assert ogdc.pe_ttm == 5.03
    assert ogdc.free_float_pct == 15.0
    assert ogdc.market_cap == pytest.approx(1_319_739_879_540)
    assert ogdc.annual["EPS"]["2026"] == 56.35
    assert ogdc.quarterly["EPS"]["Q1 2027"] == 13.60
    assert ogdc.ratios["EPS Growth (%)"]["2025"] == -18.71
    assert ogdc.fiscal_year_end == "June"
    assert len(ogdc.announcements) >= 10
    assert all(a.url and a.url.endswith(".pdf") for a in ogdc.announcements if a.url)


def test_parse_index():
    rows = parse_index((FIXTURES / "index_KSE100.html").read_text())
    assert len(rows) == 100
    abl = rows[0]
    assert abl.symbol == "ABL" and abl.price == 170.58 and abl.change_pct == pytest.approx(0.217)


def test_ttm_eps_matches_psx_pe(ogdc):
    # PSX's P/E is price / TTM EPS. Our own calculation from the tables should agree:
    # FY2026 56.35 - Q1 2026 8.91 + Q1 2027 13.60 = 61.04, and 306.85 / 61.04 = 5.03.
    ogdc_no_pe = CompanyPage(**{**ogdc.__dict__, "pe_ttm": None})
    eps, source = ttm_eps(ogdc_no_pe)
    assert eps == pytest.approx(61.04, abs=0.01)
    assert "quarters" in source
    assert ogdc.price / eps == pytest.approx(ogdc.pe_ttm, abs=0.01)


def test_dcf_no_growth_equals_perpetuity_ish():
    # With zero growth for 5 years then 5%, value sits between EPS/r and EPS/(r-g).
    v = earnings_dcf(10, 0.0)
    assert 10 / 0.17 < v < 10 / 0.12


def test_valuation_uses_sector_peers(ogdc):
    peers = {f"P{i}": {"sector": ogdc.sector, "pe_ttm": pe} for i, pe in enumerate([4.0, 5.0, 6.0])}
    v = valuation(ogdc, peers)
    names = [m["name"] for m in v["methods"]]
    assert names == ["Relative P/E", "Earnings power (no growth)", "Earnings DCF (5 years)"]
    assert v["methods"][0]["value"] == pytest.approx(61.0 * 5.0, rel=0.01)
    assert v["fair_low"] <= v["fair_value"] <= v["fair_high"]
    assert v["label"] in {"Undervalued", "Fairly valued", "Overvalued"}
    assert 0 <= v["range_position_pct"] <= 100


def test_valuation_loss_making():
    page = CompanyPage(symbol="X", price=10, annual={"EPS": {"2025": -1.0, "2026": -2.0}})
    assert valuation(page, {})["label"] == "Loss-making"


def test_quality_score(ogdc):
    q = quality(ogdc)
    assert 0 <= q["score"] <= 100
    assert set(q["parts"]) == {"profitability", "growth", "stability"}
    assert q["missing"] == ["cash_flow"]  # no statements given: left out, not scored zero
    assert q["parts"]["profitability"]["score"] == 100  # 54% net margin
    assert "+53%" in q["parts"]["growth"]["detail"]  # Q1 EPS 13.60 vs 8.91


def test_quality_without_data():
    assert quality(CompanyPage(symbol="X"))["score"] is None


@pytest.mark.parametrize(
    "title,sentiment,impact",
    [
        ("GAS/CONDENSATE DISCOVERY AT BITRISIM NORTHWEST-1 EXPLORATORY WELL", "positive", "high"),
        ("Credit of First Interim Cash Dividend (D-100)", "positive", "medium"),
        ("Notice of Annual General Meeting", "neutral", "low"),
        ("Transmission of Quarterly Report for the Period Ended September 30, 2026", "neutral", "low"),
        ("Suspension of plant operations due to fire", "negative", "high"),
    ],
)
def test_news_rules(title, sentiment, impact):
    r = rule_analysis(Announcement(date="Nov 1, 2026", title=title, category="Others"), None)
    assert (r["sentiment"], r["impact"]) == (sentiment, impact)


def test_results_use_momentum():
    a = Announcement(date="Oct 30, 2026", title="Financial Results for the Quarter Ended September 30, 2026", category="Financial Results")
    r = rule_analysis(a, {"score": 90, "detail": "Q1 EPS up"})
    assert r["sentiment"] == "positive" and r["impact"] == "high"


def test_unstable_earnings_are_valued_conservatively():
    # Refinery-like history: losses, then one strong year.
    page = CompanyPage(
        symbol="R", price=11.5, pe_ttm=2.61,
        annual={"EPS": {"2023": -2.34, "2024": 0.18, "2025": -0.53, "2026": 1.96}},
    )
    v = with_health(valuation(page, {}), 80)
    assert v["earnings_stable"] is False
    assert v["confidence"] == "Low"
    assert v["growth_used"] == 0.05
    ttm = 11.5 / 2.61
    normal = (0.18 - 0.53 + 1.96) / 3
    assert v["methods"][-1]["value"] == pytest.approx(earnings_dcf((ttm + normal) / 2, 0.05))


def test_negative_average_earnings_is_loss_making():
    page = CompanyPage(symbol="L", price=10, pe_ttm=5, annual={"EPS": {"2024": -5.0, "2025": -3.0, "2026": 1.0}})
    assert valuation(page, {})["label"] == "Loss-making"


def test_stable_company_has_confidence(ogdc):
    peers = {f"P{i}": {"sector": ogdc.sector, "pe_ttm": pe} for i, pe in enumerate([4.0, 5.0, 6.0])}
    v = with_health(valuation(ogdc, peers), 80)
    assert v["earnings_stable"] is True
    assert v["confidence"] in {"High", "Medium"}


def _priced(upside, stable=True, yld=0.0, years=3):
    return {"fair_value": 100 * (1 + upside / 100), "upside_pct": upside, "label": "Undervalued" if upside >= 20 else "Fairly valued",
            "earnings_stable": stable, "dividend_yield_pct": yld, "confidence": None, "confidence_reason": None, "_years": years, "_group_gap": None}


def test_cheap_but_weak():
    assert with_health(_priced(30), 54)["label"] == "Cheap but weak"
    assert with_health(_priced(30), None)["label"] == "Cheap but weak"
    assert with_health(_priced(30), 55)["label"] == "Undervalued"
    assert with_health(_priced(10), 20)["label"] == "Fairly valued"  # only the Undervalued call needs good health


def test_new_confidence():
    assert with_health(_priced(30, yld=6), 60)["confidence"] == "High"
    assert with_health(_priced(30, yld=3), 60)["confidence"] == "Medium"  # no strong dividend behind it
    assert with_health(_priced(30, yld=6), 50)["confidence"] == "Medium"
    assert with_health(_priced(70, yld=6), 60)["confidence"] == "Low"  # very large gap
    assert with_health(_priced(30, stable=False, yld=6), 60)["confidence"] == "Low"
    assert with_health(_priced(30, yld=6, years=2), 60)["confidence"] == "Low"
    assert with_health(_priced(30, yld=23), 60)["confidence"] == "Medium"  # likely a one-off special dividend


def test_overvalued_dividend_payer_is_low_confidence():
    v = _priced(-30, yld=7)
    v["label"] = "Overvalued"
    assert with_health(v, 70)["confidence"] == "Low"
    v = _priced(-30, yld=1)
    v["label"] = "Overvalued"
    assert with_health(v, 70)["confidence"] == "Medium"


def test_fair_value_far_above_price_is_checked(ogdc):
    peers = {f"P{i}": {"sector": ogdc.sector, "pe_ttm": pe} for i, pe in enumerate([40.0, 50.0, 55.0])}
    v = with_health(valuation(ogdc, peers), 80)
    assert v["upside_pct"] > 100
    assert v["label"] == "Check the data" and v["confidence"] == "Low"

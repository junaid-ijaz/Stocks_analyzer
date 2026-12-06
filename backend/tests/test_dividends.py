from datetime import datetime
from pathlib import Path

import pytest

from app import db
from app.analysis.dividends import dividend_summary, parse_dividend_text
from app.config import settings
from app.parser import Announcement, CompanyPage, parse_company, parse_index

FIXTURES = Path(__file__).parent / "fixtures"
PAD = " Dear Sir, we are pleased to inform you that the Board of Directors of the Company met today. " * 3

# Wording copied from real PSX results letters.
OGDC = (
    PAD + "has approved as follows: CASH DIVIDEND An Interim cash dividend for the quarter ended September 30, "
    "2026 @ Rs 5/- per share i.e. 50 percent. This represents the highest ever dividend declared by the Company "
    "for the first quarter. The above entitlement will be paid to the shareholders"
)
UBL = (
    PAD + "recommended the following: (i) CASH DIVIDEND An Interim Cash Dividend for the 3rd Quarter ended 30 "
    "September 2026 at Rs.___/- per share i.e. _____%. This is in addition to interim Dividend already paid at "
    "Rs.16/- per share i.e.320%. (ii) BONUS SHARES --- NIL --- (iii) RIGHT SHARES --- NIL ---"
)


def test_ogdc_letter():
    r = parse_dividend_text(OGDC)
    assert r["cash_per_share"] == 5.0
    assert r["cash_percent"] == 50.0
    assert r["kind"] == "interim"
    assert r["bonus_percent"] is None


def test_blank_amount_means_none_and_ignores_earlier_dividend():
    r = parse_dividend_text(UBL)
    assert r["cash_per_share"] is None
    assert r["none_declared"] is True


@pytest.mark.parametrize(
    "text,per_share,percent",
    [
        ("Final cash dividend of 25% (Rs. 2.50 per share) for the year ended June 30, 2026.", 2.5, 25.0),
        ("CASH DIVIDEND A final cash dividend @ 150% i.e. Rs. 15.00 per share.", 15.0, 150.0),
        ("Cash dividend: Interim cash dividend of 35 percent.", 3.5, 35.0),
    ],
)
def test_common_formats(text, per_share, percent):
    r = parse_dividend_text(PAD + text)
    assert r["cash_per_share"] == pytest.approx(per_share)
    assert r["cash_percent"] == pytest.approx(percent)


def test_nil_dividend():
    r = parse_dividend_text(PAD + "(i) CASH DIVIDEND --- NIL --- (ii) BONUS SHARES --- NIL ---")
    assert r["none_declared"] and r["cash_per_share"] is None


def test_face_value_scales_percent():
    r = parse_dividend_text(PAD + "Cash dividend: interim cash dividend of 20%.", face_value=5.0)
    assert r["cash_per_share"] == pytest.approx(1.0)


def test_scanned_letter_is_unreadable():
    assert parse_dividend_text("   ")["readable"] is False


def test_face_value_parsed():
    page = parse_company("OGDC", (FIXTURES / "company_OGDC.html").read_text())
    assert page.face_value == 10.0


def test_kmi_index_parses():
    members = {r.symbol for r in parse_index((FIXTURES / "index_KMIALLSHR.html").read_text())}
    assert len(members) > 250
    assert "OGDC" in members and "MEBL" in members  # Shariah-compliant
    assert "HBL" not in members and "ABL" not in members  # conventional banks


@pytest.fixture
def temp_db(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "db_path", tmp_path / "t.sqlite3")
    monkeypatch.setattr(db, "_conn", None)
    yield
    db._conn = None


def _store(url, symbol, data):
    import json

    db.execute("INSERT INTO dividend_letters (url, symbol, read_at, data) VALUES (?, ?, ?, ?)", (url, symbol, "x", json.dumps(data)))


def test_summary_sums_last_twelve_months(temp_db):
    page = CompanyPage(symbol="OGDC", price=300.0)
    _store("a", "OGDC", {"date": "Oct 30, 2026", "readable": True, "cash_per_share": 5.0, "kind": "interim"})
    _store("b", "OGDC", {"date": "Sep 4, 2026", "readable": True, "cash_per_share": 7.0, "kind": "final"})
    _store("c", "OGDC", {"date": "Sep 4, 2025", "readable": True, "cash_per_share": 9.0, "kind": "final"})
    s = dividend_summary(page, ttm_eps=60.0, today=datetime(2026, 12, 6))
    assert s["status"] == "Pays dividends"
    assert s["dps_last_12m"] == 12.0
    assert s["yield_pct"] == pytest.approx(4.0)
    assert s["payout_ratio_pct"] == pytest.approx(20.0)
    assert [d["per_share"] for d in s["declared"]] == [5.0, 7.0, 9.0]
    assert s["last_12m_is_minimum"] is False  # letters go back more than a year


def test_short_history_marks_minimum(temp_db):
    page = CompanyPage(symbol="OGDC", price=300.0)
    _store("a", "OGDC", {"date": "Oct 30, 2026", "readable": True, "cash_per_share": 5.0})
    _store("b", "OGDC", {"date": "Sep 4, 2026", "readable": True, "cash_per_share": 6.0})
    s = dividend_summary(page, today=datetime(2026, 12, 6))
    assert s["dps_last_12m"] == 11.0 and s["last_12m_is_minimum"] is True
    assert s["covers_since"] == "Sep 4, 2026"


def test_unreadable_letters_give_unknown_not_no(temp_db):
    page = CompanyPage(symbol="X", price=10.0)
    _store("a", "X", {"date": "Oct 1, 2026", "readable": True, "none_declared": True})
    _store("b", "X", {"date": "Aug 1, 2026", "readable": False})
    assert dividend_summary(page, today=datetime(2026, 12, 6))["status"] == "Unknown"


def test_all_letters_say_none(temp_db):
    page = CompanyPage(symbol="X", price=10.0)
    _store("a", "X", {"date": "Oct 1, 2026", "readable": True, "none_declared": True})
    assert dividend_summary(page, today=datetime(2026, 12, 6))["status"] == "No recent dividend"


def test_dividend_title_counts_as_paid(temp_db):
    page = CompanyPage(
        symbol="X", price=10.0,
        announcements=[Announcement(date="Nov 23, 2026", title="Credit of First Interim Cash Dividend (D-100)", category="Others")],
    )
    s = dividend_summary(page, today=datetime(2026, 12, 6))
    assert s["status"] == "Pays dividends" and s["dps_last_12m"] is None

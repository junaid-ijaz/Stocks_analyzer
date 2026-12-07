from datetime import date
from pathlib import Path

import pytest

from app import insiders as ins
from app.parser import Announcement

FORM = Path(__file__).parent / "fixtures" / "insider_BAHL.gif"
CELLS = dict(sr="1", person="Ali Abbas (Executive)", form="CDC", market="Ready", date="2026-10-19", nature="BUY", shares="364", rate="411.98", held="2090", held_pct="0.00")


def test_reads_a_real_form():
    rows = ins.read_form(FORM.read_bytes(), date(2026, 11, 20))
    assert [(r["date"], r["person"], r["role"], r["action"], r["shares"], r["price"], r["held"]) for r in rows] == [
        ("2026-11-18", "Syed Anser Abbas Zaidi", "Executive", "Sold", 5000, 170.01, 8470),
        ("2026-11-19", "Syed Anser Abbas Zaidi", "Executive", "Sold", 8000, 170.08, 470),
    ]


def test_form_rejected_if_a_trade_is_after_it_was_filed():
    assert ins.read_form(FORM.read_bytes(), date(2026, 11, 18)) == []


@pytest.mark.parametrize("bad", [{"date": "2026-13-01"}, {"shares": "3b4"}, {"shares": "0"}, {"shares": "36.4"}, {"rate": "41l.98"}, {"nature": ""}, {"person": ""}])
def test_doubtful_rows_rejected(bad):
    assert ins.parse_row(CELLS, date(2026, 10, 21))["action"] == "Bought"
    assert ins.parse_row({**CELLS, **bad}, date(2026, 10, 21)) is None


def test_gift_has_no_price():
    r = ins.parse_row({**CELLS, "nature": "GIFT-OUT", "rate": "0.00", "held": "?"}, date(2026, 10, 21))
    assert r["action"] == "Gift-out" and r["price"] is None and r["held"] is None


def test_numbers_and_names():
    assert ins.number("1,154,176") == 1154176 and ins.number("5.44%") == 5.44 and ins.number("1,15") is None and ins.number("") is None
    assert ins.split_person("HASSAN AHMED Executive Director)") == ("HASSAN AHMED", "Executive Director")
    assert ins.split_person("Minor Khan (Minor of Ali; Executive)") == ("Minor Khan", "Minor of Ali; Executive")
    assert ins.split_person("ABC (Pvt.) Ltd (Substantial Shareholder)") == ("ABC (Pvt.) Ltd", "Substantial Shareholder")
    assert ins.split_person("Jane Doe (1234567890123 (Substantial Shareholder)") == ("Jane Doe", "Substantial Shareholder")
    assert ins.split_person("Jane (Spouse of Joe; null)") == ("Jane", "Spouse of Joe")


def test_which_filings():
    f = lambda t, image="1-1.gif": ins.is_insider_filing(Announcement("Dec 1, 2026", t, "Others", None, image))
    assert f("Disclosure of Interest by a Director CEO") and f("Compliance with Clause 5.6.4 (b)")
    assert not f("Shariah Disclosure") and not f("Disclosure of Interest by a Director", None)


def test_summary():
    t = dict(person="A", role=None, action="Bought", market="Ready", shares=100, price=10.0, held=500, held_pct=0.1, date="2026-11-01")
    f = lambda image, *rows: {"image": image, "filed": "2026-11-02", "pdf": None, "data": list(rows)}
    s = ins.summarise([
        f("1", t, t),  # two equal trades on one form are both real
        f("2", t),  # filed again
        f("3", {**t, "date": "2026-01-01"}, {**t, "market": "Future"}, {**t, "action": "Gift-in", "price": None}),
        f("4"),
    ], date(2026, 12, 7))
    assert s["bought"] == {"shares": 200, "value": 2000, "people": 1} and s["sold"]["shares"] == 0
    assert len(s["trades"]) == 5 and len(s["unread"]) == 1 and s["trades"][-1]["date"] == "2026-01-01"


def test_insiders_never_affect_prices():
    for name in ("plan", "valuation", "quality", "outlook"):
        assert "insider" not in (Path(ins.__file__).parent / "analysis" / f"{name}.py").read_text().lower()

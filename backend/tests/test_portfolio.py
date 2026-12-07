from datetime import date, datetime

import pytest

from app import accounts, db, track_record
from app.analysis.common import PKT
from app.analysis.portfolio import checkup
from tests.test_accounts import new_client, sign_in, site  # noqa: F401  (site is a fixture)


def row(symbol, sector="CEMENT", price=100.0, label="Fairly valued", health=70, confidence="High", **extra):
    return {"symbol": symbol, "name": symbol, "sector": sector, "price": price, "change": 2.0, "change_pct": 2.0, "valuation_label": label, "valuation_confidence": confidence, "quality_score": health, "dividend_yield_pct": 5.0, "dividend_yield_is_minimum": False, **extra}


def run(rows, shares=None, cost=None, news=()):
    return checkup([{"symbol": r["symbol"], "shares": (shares or {}).get(r["symbol"], 10), "cost": cost} for r in rows], {r["symbol"]: r for r in rows}, list(news))


def level(result, title):
    return next((c["level"] for c in result["checks"] if title in c["title"]), None)


SPREAD = [row("A"), row("B", "COMMERCIAL BANKS"), row("C", "FERTILIZER"), row("D", "PHARMACEUTICALS"), row("E", "REFINERY")]


def test_well_spread():
    r = run(SPREAD, cost=80)
    assert {c["level"] for c in r["checks"]} == {"good"}
    t = r["total"]
    assert (t["value"], t["today"], t["gain"], round(t["gain_pct"], 6), t["dividends"]) == (5000, 100, 1000, 25, 250)
    assert t["gain_covers_all"] and not t["dividends_minimum"]
    assert sum(s["weight"] for s in r["sectors"]) == pytest.approx(100)


def test_concentrated():
    assert level(run([row("A")]), "All in one company") == "problem"
    r = run(SPREAD, {"A": 200})
    assert level(r, "A lot in one company") == "problem" and level(r, "A lot in one sector") == "problem"
    assert r["checks"][0]["level"] == "problem"  # worst first
    assert level(run([row("A"), row("B", "REFINERY")]), "Only a few") == "watch"


def test_mixed_bag_is_not_one_sector():
    assert level(run([row(s, "MISCELLANEOUS") for s in "ABCDE"]), "A lot in one sector") is None


def test_overvalued_and_weak():
    r = run([row("A", label="Overvalued", health=30), *SPREAD[1:]], {"A": 12})
    assert level(r, "look overvalued") == "watch" and level(r, "Weak companies") == "watch"
    # A shaky estimate isn't held against a company.
    unsure = run([row(x["symbol"], x["sector"], label="Overvalued", confidence="Low") for x in SPREAD])
    assert level(unsure, "overvalued") is None and level(unsure, "Price: not enough") == "unknown"


def test_flagged_and_losing():
    r = run([row("A", name="A Limited SUSPENDED"), row("B", "REFINERY", label="Loss-making"), *SPREAD[2:]])
    assert level(r, "flagged") == "problem" and level(r, "Making a loss") == "watch"


def test_no_price_is_left_out_of_totals():
    r = run([*SPREAD, {"symbol": "Z", "name": "Z"}], cost=80)
    assert r["total"]["value"] == 5000 and not r["total"]["gain_covers_all"]
    assert r["holdings"][-1]["weight"] is None
    assert run([{"symbol": "Z", "name": "Z"}])["total"] is None
    assert checkup([], {}, [])["checks"] == []


def test_scenarios():
    s = {x["title"]: x for x in run(SPREAD)["scenarios"]}
    cut = s["Interest rates fall"]
    assert cut["helped"] == ["A"] and cut["hurt"] == ["B"] and cut["helped_pct"] == pytest.approx(20)
    assert s["Interest rates rise"]["helped"] == ["B"]


def test_news_is_theirs():
    def item(title, effect="negative", sectors=(), companies=()):
        return {"title": title, "effect": effect, "sectors": [{"name": s, "effect": effect} for s in sectors], "companies": [{"symbol": c} for c in companies]}
    r = run(SPREAD, news=[item("sector", sectors=["Cement"]), item("other", sectors=["Sugar"]), item("mine", "neutral", companies=["A"])])
    assert [n["title"] for n in r["news"]] == ["mine", "sector"]


def test_portfolio_api(monkeypatch):
    c, _ = sign_in(monkeypatch)
    assert c.put("/api/portfolio/aaa", json={"shares": 10, "cost": 90}).status_code == 204
    assert c.put("/api/portfolio/AAA", json={"shares": 20}).status_code == 204  # replaces it
    assert c.get("/api/me").json()["holdings"] == {"AAA": {"shares": 20, "cost": None}}
    r = c.get("/api/portfolio").json()
    assert r["total"]["value"] == 2000 and r["total"]["gain"] is None
    other, _ = sign_in(monkeypatch, "2")
    assert other.get("/api/portfolio").json()["holdings"] == []
    other.delete("/api/portfolio/AAA")
    assert c.get("/api/me").json()["holdings"]
    c.delete("/api/portfolio/AAA")
    assert c.get("/api/me").json()["holdings"] == {}


@pytest.mark.parametrize("body", [{"shares": 0}, {"shares": -1}, {"shares": 1.5}, {"shares": 1, "cost": 0}, {"shares": 1, "cost": -5}, {}])
def test_bad_holdings_refused(monkeypatch, body):
    c, _ = sign_in(monkeypatch)
    assert c.put("/api/portfolio/AAA", json=body).status_code == 422


def test_portfolio_is_private(monkeypatch):
    anyone = new_client()
    assert [anyone.get("/api/portfolio").status_code, anyone.put("/api/portfolio/AAA", json={"shares": 1}).status_code, anyone.delete("/api/portfolio/AAA").status_code] == [401] * 3
    c, _ = sign_in(monkeypatch)
    assert c.put("/api/portfolio/NOPE", json={"shares": 1}).status_code == 404
    monkeypatch.setattr(accounts, "MAX_HOLDINGS", 1)
    assert [c.put(f"/api/portfolio/{s}", json={"shares": 1}).status_code for s in ("AAA", "BBB", "AAA")] == [204, 409, 204]
    c.delete("/api/me")
    assert not db.execute("SELECT 1 FROM holdings")


# ---- track record ----

@pytest.mark.parametrize("now,day", [
    ("2026-12-07 16:59", None), ("2026-12-07 17:00", "2026-12-07"), ("2026-12-08 08:59", "2026-12-07"), ("2026-12-08 09:00", None),
    ("2026-12-12 12:00", "2026-12-11"), ("2026-12-13 12:00", "2026-12-11"), ("2026-12-14 08:00", "2026-12-11"),
])
def test_closed_day(now, day):
    got = track_record.closed_day(datetime.fromisoformat(now).replace(tzinfo=PKT))
    assert (got and got.isoformat()) == day


def test_ratings_are_saved_once_and_never_changed(monkeypatch):
    monkeypatch.setattr(track_record, "MIN_COMPANIES", 2)
    mon, tue, wed = date(2026, 12, 7), date(2026, 12, 8), date(2026, 12, 9)
    rows = [row("A", fair_value=150), row("B", label="Loss-making"), {"symbol": "C", "price": 5.0}]
    assert track_record.save(mon, rows[:1]) == 0  # data not loaded yet
    assert track_record.save(mon, rows) == 2  # C has no rating
    assert track_record.save(mon, [row("A", price=1), row("B", price=1)]) == 0
    assert db.execute("SELECT price FROM ratings WHERE symbol = 'A'")[0]["price"] == 100
    assert track_record.save(tue, rows) == 0  # holiday: the same prices again
    assert track_record.save(wed, [row("A", price=101), row("B", price=102)]) == 2

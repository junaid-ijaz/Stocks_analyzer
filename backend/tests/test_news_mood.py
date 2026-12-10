from datetime import date, datetime

import pytest

from app import db, market_mood
from app.analysis.common import PKT
from app.analysis.news_mood import index_change, index_weights, judge, next_session, outlook
from app.config import settings


def at(y, m, d, h, mi=0):
    return datetime(y, m, d, h, mi, tzinfo=PKT)


# 7 Dec 2026 is a Monday.
@pytest.mark.parametrize("now, last_close, target, trading", [
    (at(2026, 12, 8, 18), date(2026, 12, 8), date(2026, 12, 9), False),   # Tuesday evening -> Wednesday
    (at(2026, 12, 9, 7), date(2026, 12, 8), date(2026, 12, 9), False),    # Wednesday early -> Wednesday
    (at(2026, 12, 9, 11), date(2026, 12, 8), date(2026, 12, 9), True),    # Wednesday during trading
    (at(2026, 12, 11, 18), date(2026, 12, 11), date(2026, 12, 14), False),  # Friday night -> Monday
    (at(2026, 12, 12, 12), date(2026, 12, 11), date(2026, 12, 14), False),  # Saturday -> Monday
    (at(2026, 12, 13, 23), date(2026, 12, 11), date(2026, 12, 14), False),  # Sunday -> Monday
    (at(2026, 12, 14, 8), date(2026, 12, 11), date(2026, 12, 14), False),   # Monday early -> Monday
])
def test_next_session(now, last_close, target, trading):
    s = next_session(now)
    assert (s["last_close"], s["target_day"], s["trading"]) == (last_close, target, trading)
    assert s["since"] == datetime(last_close.year, last_close.month, last_close.day, 17, tzinfo=PKT)


SINCE = at(2026, 12, 8, 17)
COMPANIES, SECTORS = index_weights([
    {"symbol": "HBL", "weight_pct": 20, "sector": "Banks"},
    {"symbol": "MCB", "weight_pct": 10, "sector": "Banks"},
    {"symbol": "TGL", "weight_pct": 0.5, "sector": "Glass & ceramics"},
])


def item(effect, scope="market", topic="rate", sectors=(), companies=(), hour=19, title="x", kind="news"):
    return {
        "kind": kind, "effect": effect, "scope": scope, "topic": topic, "title": title, "url": f"u/{title}", "source": "Dawn", "why": "",
        "published": at(2026, 12, 8, hour).isoformat(), "sectors": [{"name": s, "effect": effect} for s in sectors],
        "companies": [{"symbol": c, "name": c} for c in companies],
    }


def read(items):
    return outlook(items, SINCE, COMPANIES, SECTORS)


def test_weights_by_index_share():
    assert SECTORS["Banks"] == pytest.approx(0.3)
    banks = read([item("positive", "sector", "sector", ["Banks"], title="a"), item("negative", "sector", "sector", ["Glass & ceramics"], title="b"),
                  item("positive", "company", "company", companies=["TGL"], title="c")])
    assert banks["lean"] == "positive"
    assert banks["top_good"][0]["title"] == "a"
    assert banks["negative"] == pytest.approx(0.02)  # glass is tiny, so its floor counts


def test_recaps_old_news_and_paperwork_dont_count():
    found = read([
        item("negative", topic="index", title="KSE-100 sheds 900 points"),
        item("negative", hour=15, title="before the close"),
        item("negative", kind="announcement", title="paperwork"),
        item("neutral", title="no effect"),
        item("positive", title="rate cut"),
    ])
    assert found["counted"] == 1 and found["lean"] == "quiet"


def test_mixed_and_quiet():
    assert read([item("positive", title="a"), item("negative", title="b"), item("positive", title="c")])["lean"] == "positive"
    assert read([item("positive", title="a"), item("negative", title="b"), item("positive", "company", "company", companies=["TGL"], title="c")])["lean"] == "mixed"
    assert read([item("positive", title="a"), item("positive", title="b")])["lean"] == "quiet"
    assert read([])["lean"] == "quiet"
    assert read([item("negative", title=t) for t in "abc"])["lean"] == "negative"


def test_judge():
    assert judge("positive", 0.5) == "right"
    assert judge("positive", -0.5) == "wrong"
    assert judge("negative", -0.3) == "right"
    assert judge("negative", 0.05) == "flat"
    assert judge("mixed", 1.0) is None
    assert judge("positive", None) is None


def test_index_change():
    rows = [{"weight_pct": 60, "change_pct": 1.0}, {"weight_pct": 40, "change_pct": -0.5}]
    assert index_change(rows) == 0.4
    assert index_change([{"weight_pct": 10, "change_pct": 1.0}]) is None  # too little of the index


@pytest.fixture
def fresh_db(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "db_path", tmp_path / "t.sqlite3")
    monkeypatch.setattr(db, "_conn", None)
    yield
    db._conn = None


def call(lean):
    return {"lean": lean, "score": 0.5, "counted": 4}


def test_call_is_fixed_at_the_open(fresh_db):
    day = date(2026, 12, 9)
    assert market_mood.save_call(day, call("positive"))
    assert market_mood.save_call(day, call("negative"))  # updated until the open
    assert market_mood.record_open(day, 0.6, "ref-tue") == "saved"
    assert not market_mood.save_call(day, call("positive"))
    assert market_mood.record_open(day, -1.0, "ref-tue") == "skipped"  # only once
    assert market_mood.record_close(day, 0.9, "ref-tue")
    r = market_mood.record()
    assert (r["right"], r["scored"], r["started"]) == (0, 1, "2026-12-09")
    assert r["days"][0] == {"day": "2026-12-09", "lean": "negative", "counted": 4, "open_pct": 0.6, "close_pct": 0.9, "result": "wrong"}


def test_holiday_is_dropped(fresh_db):
    market_mood.save_call(date(2026, 12, 9), call("positive"))
    market_mood.record_open(date(2026, 12, 9), 0.6, "same")
    market_mood.save_call(date(2026, 12, 10), call("positive"))
    assert market_mood.record_open(date(2026, 12, 10), 0.6, "same") == "holiday"
    assert market_mood.saved(date(2026, 12, 10)) is None
    assert market_mood.record()["scored"] == 1

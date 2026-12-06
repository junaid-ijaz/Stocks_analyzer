from app import db, service
from app.config import settings
from app.parser import IndexRow


def test_rows_not_analysed_yet(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "db_path", tmp_path / "t.sqlite3")
    monkeypatch.setattr(db, "_conn", None)
    db.save_snapshot("AAA", "X", {"symbol": "AAA", "name": "A", "sector": "X", "price": 9.0, "market_cap": 500.0})
    rows = [IndexRow(s, s, 10.0, price, 0.0, 0.0, 1.0, 0.0, 100.0) for s, price in (("AAA", None), ("BBB", 5.0))]
    a, b = service._market_rows(rows, {"BBB"})
    assert a["price"] == 9.0 and a["market_cap"] == 500.0 and a["free_float_cap"] == 100.0
    assert b["market_cap"] is None and b["shariah"] is True and "valuation_label" not in b
    assert [p["close"] for p in db.price_history("BBB")] == [5.0]

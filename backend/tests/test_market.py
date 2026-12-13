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


def test_search_list(tmp_path, monkeypatch):
    import asyncio
    from app import psx

    monkeypatch.setattr(settings, "db_path", tmp_path / "t.sqlite3")
    monkeypatch.setattr(db, "_conn", None)
    db.save_snapshot("AAA", "X", {"symbol": "AAA", "name": "Alpha", "sector": "X", "price": 9.0, "market_cap": 500.0})

    async def index(_, **__):
        return [IndexRow("BBB", "Beta", 10.0, 5.0, 0.0, 1.5, 1.0, 0.0, 100.0)]

    async def down(_, **__):
        raise psx.PSXError("down")

    monkeypatch.setattr(psx, "get_index", index)
    a, b = asyncio.run(service.search_list())
    assert (a["symbol"], a["price"], a["sector"]) == ("AAA", 9.0, "X") and (b["name"], b["change_pct"], b["sector"]) == ("Beta", 1.5, None)
    monkeypatch.setattr(psx, "get_index", down)
    assert [c["symbol"] for c in asyncio.run(service.search_list())] == ["AAA"]


def test_stock_summary(monkeypatch):
    import asyncio
    from fastapi.testclient import TestClient
    from app import main

    async def overview(group, required):
        assert (group, required) == ("all", settings.cost_of_equity)
        return {"stocks": [{"symbol": "AAA", "name": "Alpha", "fair_value": 12.0}]}

    monkeypatch.setattr(service, "market_overview", overview)
    assert asyncio.run(service.stock_summary("AAA"))["fair_value"] == 12.0
    client = TestClient(main.app)  # no "with": the background jobs don't start
    assert client.get("/api/stocks/aaa/summary").json()["name"] == "Alpha"
    assert client.get("/api/stocks/ZZZ/summary").status_code == 404
    assert client.get("/api/stocks/bad!/summary").status_code == 400

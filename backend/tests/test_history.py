import json

from app.history import parse_chart


def chart(**quote):
    return json.dumps({"chart": {"result": [{"meta": {"gmtoffset": 18000}, "timestamp": [1764820800, 1764907200], "indicators": {"quote": [quote]}}]}})


def test_parses_and_skips_holidays():
    c = parse_chart(chart(open=[10, None], high=[12, None], low=[9, None], close=[11, None], volume=[500, None]))
    assert c == [{"time": "2025-12-04", "open": 10, "high": 12, "low": 9, "close": 11, "volume": 500, "adj": None}]


def test_repairs_bad_bars():
    c = parse_chart(chart(open=[0, 10], high=[None, 9], low=[0, 11], close=[8, 12], volume=[None, 1]))
    assert c[0]["open"] == c[0]["low"] == c[0]["high"] == 8
    assert (c[1]["high"], c[1]["low"]) == (12, 10)


def test_unknown_symbol():
    assert parse_chart('{"chart": {"result": null, "error": {}}}') == []


def test_skips_repeated_close_without_trades():
    c = parse_chart(chart(open=[10, 11], high=[12, 11], low=[9, 11], close=[11, 11], volume=[500, 0]))
    assert len(c) == 1

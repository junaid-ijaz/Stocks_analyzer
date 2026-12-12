from datetime import date

import pytest

from app.analysis.income_backtest import month_keys, months_back, one_company, simulate

TODAY = date(2026, 12, 12)


def candles(*rows):
    return [{"time": t, "close": c} for t, c in rows]


A = candles(("2025-12-11", 99.0), ("2025-12-12", 100.0), ("2026-06-10", 105.0), ("2026-12-11", 120.0))
A_DIVS = [
    {"date": "2025-12-12", "amount": 9.0},  # ex-date on the day we buy at the close: not ours
    {"date": "2026-03-20", "amount": 5.0},
    {"date": "2026-09-15", "amount": 3.0},
    {"date": "2026-12-20", "amount": 4.0},  # after our last price: not counted yet
]


def test_months_back():
    assert months_back(TODAY, 12) == date(2025, 12, 12)
    assert months_back(date(2026, 3, 31), 1) == date(2026, 2, 28)
    assert months_back(TODAY, 36) == date(2023, 12, 12)


def test_month_keys():
    assert month_keys(date(2025, 11, 5), date(2026, 2, 1)) == ["2025-11", "2025-12", "2026-01", "2026-02"]


def test_one_company_buys_at_start_and_collects_later_dividends():
    c = one_company("A", 10_050, A, A_DIVS, date(2025, 12, 12), 0.15)
    assert c["bought_on"] == "2025-12-12" and c["bought_at"] == 100 and c["shares"] == 100 and c["cost"] == 10_000
    assert [p["date"] for p in c["payments"]] == ["2026-03-20", "2026-09-15"]
    assert c["dividends"] == pytest.approx((5 + 3) * 100 * 0.85)
    assert c["value"] == 12_000 and c["price_change_pct"] == pytest.approx(20)


def test_missing_history_or_too_expensive():
    assert one_company("B", 10_000, candles(("2026-05-01", 10.0), ("2026-12-11", 12.0)), [], date(2025, 12, 12), 0.15)["missing"]
    assert one_company("C", 10_000, [], [], date(2025, 12, 12), 0.15)["missing"]
    assert one_company("D", 50, A, [], date(2025, 12, 12), 0.15)["missing"]  # one share costs 100
    # Priced before the start, but not again for months: it wasn't trading.
    assert one_company("E", 10_000, candles(("2025-11-01", 10.0), ("2026-03-01", 11.0)), [], date(2025, 12, 12), 0.15)["missing"]


def test_simulate_totals_months_and_goal():
    data = {"A": {"candles": A, "dividends": A_DIVS}, "B": {"candles": candles(("2026-05-01", 10.0)), "dividends": []}}
    out = simulate([{"symbol": "A", "invest": 10_000}, {"symbol": "B", "invest": 10_000}], data, 12, 0.0, goal_per_year=1_000, today=TODAY)
    assert out["tested"] == 1 and out["missing"] == 1
    assert out["invested"] == 10_000 and out["value_now"] == 12_000 and out["dividends"] == 800
    assert out["total_return_pct"] == pytest.approx(28)
    assert out["goal"] == 1_000 and out["goal_met_pct"] == pytest.approx(80)
    months = {m["month"]: m["amount"] for m in out["per_month"]}
    assert months["2026-03"] == 500 and months["2026-09"] == 300 and sum(months.values()) == 800
    assert out["per_month"][0]["month"] == "2025-12" and out["per_month"][-1]["month"] == "2026-12"


def test_nothing_testable():
    out = simulate([{"symbol": "Z", "invest": 1000}], {}, 6, 0.15, 1000, TODAY)
    assert out["tested"] == 0 and out["invested"] == 0 and out["goal_met_pct"] is None and out["total_return_pct"] is None

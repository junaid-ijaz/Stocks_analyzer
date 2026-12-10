from datetime import date

import pytest

from app.analysis.income import plan

TODAY = date(2026, 12, 10)


def history(per_year=4.0, months=(3, 9), years=range(2021, 2027)):
    return [{"date": f"{y}-{m:02d}-10", "amount": per_year / len(months)} for y in years for m in months if f"{y}-{m:02d}-10" < TODAY.isoformat()]


def row(symbol, sector="CEMENT", price=100.0, yld=8.0, pe=8.0, health=75, label="Fairly valued", cap=5e10, shariah=True, **extra):
    return {"symbol": symbol, "name": symbol, "sector": sector, "price": price, "dividend_yield_pct": yld, "pe": pe, "quality_score": health,
            "valuation_label": label, "valuation_confidence": "Medium", "market_cap": cap, "shariah": shariah, **extra}


def run(rows, divs=None, traded=None, chosen=None, **kw):
    args = {"amount": 10000, "period": "month", "tax": "filer", "count": 8, "shariah_only": False} | kw
    divs = divs or {r["symbol"]: history(r["dividend_yield_pct"] * r["price"] / 100) for r in rows}
    return plan(args["amount"], args["period"], args["tax"], args["count"], args["shariah_only"], rows, divs, traded or {}, TODAY, [c.upper() for c in chosen or []])


SECTORS = ["CEMENT", "COMMERCIAL BANKS", "FERTILIZER", "REFINERY", "PHARMACEUTICALS", "INSURANCE", "TOBACCO", "TECHNOLOGY & COMMUNICATION", "CHEMICAL"]


def test_amount_to_invest():
    p = run([row(f"S{i}", s) for i, s in enumerate(SECTORS)], amount=10000, period="month", tax="filer")
    t = p["total"]
    # Rs 10,000 a month after 15% tax at an 8% dividend: 120,000 / 0.85 / 0.08.
    assert t["invest"] == pytest.approx(120000 / 0.85 / 0.08, rel=0.01)
    assert t["per_period_after_tax"] == pytest.approx(10000, rel=0.01)
    assert len(p["picks"]) == 8 and sum(x["weight"] for x in p["picks"]) == pytest.approx(100)
    assert sum(m["amount"] for m in p["months"]) == pytest.approx(t["yearly_after_tax"])


@pytest.mark.parametrize("period,tax,yearly_net", [("quarter", "none", 40000), ("year", "nonfiler", 10000), ("month", "filer", 120000)])
def test_periods_and_tax(period, tax, yearly_net):
    t = run([row(f"S{i}", s) for i, s in enumerate(SECTORS)], period=period, tax=tax)["total"]
    assert t["yearly_after_tax"] == pytest.approx(yearly_net, rel=0.01)


@pytest.mark.parametrize("bad,reason", [
    ({"yld": 2.0}, "dividend too small"), ({"yld": 25.0, "pe": 3}, "dividend unusually high, which often doesn't last"),
    ({"pe": 20.0}, "pays out more than it earns"), ({"pe": None}, "pays out more than it earns"), ({"health": 40}, "weaker financial health"),
    ({"cap": 1e9}, "too small or rarely traded"), ({"label": "Overvalued"}, "looks overvalued"),
    ({"name": "X Limited SUSPENDED"}, "flagged by PSX"),
])
def test_left_out(bad, reason):
    p = run([row("A"), row("B", **bad)])
    assert [x["symbol"] for x in p["picks"]] == ["A"] and p["left_out"] == [{"reason": reason, "count": 1}]


def test_unsteady_and_rarely_traded():
    p = run([row("A"), row("B"), row("C")], divs={"A": history(), "B": history(years=[2021, 2022, 2025, 2026]), "C": history()}, traded={"C": 1000})
    assert [x["symbol"] for x in p["picks"]] == ["A"]


def test_spread_across_sectors_and_shariah():
    p = run([row(f"C{i}", "CEMENT", shariah=i == 0) for i in range(5)] + [row("B", "COMMERCIAL BANKS")])
    assert sorted(x["symbol"] for x in p["picks"]) == ["B", "C0", "C1"]
    assert [x["symbol"] for x in run([row("C0"), row("C1", shariah=False)], shariah_only=True)["picks"]] == ["C0"]


def test_monthly_income_prefers_new_months():
    rows = [row("A", yld=9), row("B", "COMMERCIAL BANKS", yld=9), row("C", "FERTILIZER", yld=8.5)]
    divs = {"A": history(9, (3, 9)), "B": history(9, (3, 9)), "C": history(8.5, (6, 12))}
    assert [x["symbol"] for x in run(rows, divs, count=2)["picks"]] == ["A", "C"]
    assert [x["symbol"] for x in run(rows, divs, count=2, period="year")["picks"]] == ["A", "B"]


def test_nothing_qualifies():
    p = run([row("A", yld=1)])
    assert p["picks"] == [] and p["total"] is None


def test_every_dividend_payer_is_an_option():
    p = run([row("A"), row("B", label="Overvalued"), row("C", yld=1.0)], divs={"A": history(8), "B": history(8), "C": history(1), "D": []})
    assert [(o["symbol"], o["passed"], o["reason"], o["picked"]) for o in p["options"]] == [
        ("A", True, None, True), ("B", False, "looks overvalued", False), ("C", False, "dividend too small", False)]


def test_no_dividend_last_year_is_no_option():
    old = [{"date": f"{y}-03-10", "amount": 4.0} for y in range(2019, 2025)]
    assert run([row("A"), row("B")], divs={"A": history(8), "B": old})["options"][1:] == []


def test_user_chooses():
    rows = [row("A"), row("B", label="Overvalued"), row("C", "COMMERCIAL BANKS")]
    p = run(rows, chosen=["b", "B", "X", "A"])
    assert [x["symbol"] for x in p["picks"]] == ["B", "A"] and p["chosen_by"] == "you"
    assert next(x for x in p["picks"] if x["symbol"] == "B")["reason"] == "looks overvalued"
    assert p["total"]["per_period_after_tax"] == pytest.approx(10000, rel=0.01)
    # Shariah-only still applies to their choices.
    assert [x["symbol"] for x in run([row("A"), row("B", shariah=False)], chosen=["A", "B"], shariah_only=True)["picks"]] == ["A"]

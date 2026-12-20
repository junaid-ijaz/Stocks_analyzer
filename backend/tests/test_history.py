from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app import db, history, products
from app.main import app

START = datetime(2026, 10, 1, tzinfo=timezone.utc)


def at(days: float) -> str:
    return (START + timedelta(days=days)).isoformat(timespec="seconds")


def row(days, price, was=None):
    return {"at": at(days), "price": price, "was": was}


# The discount check


def test_not_reduced_has_no_check():
    assert history.check([row(0, 4000)]) is None
    assert history.check([row(0, 4000, 4100)]) is None  # 2% off: rounding, not a discount
    assert history.check([]) is None


def test_honest_discount():
    c = history.check([row(0, 5000), row(30, 3500, 5000)])
    assert c["status"] == "honest" and c["regular"] == 5000 and c["real_off"] == 0.3
    assert c["since"] == at(30)


def test_inflated_was_price():
    """Sold at 4,000 for a month, then "was 5,000, now 3,500": really 12.5% off, not 30%."""
    c = history.check([row(0, 4000), row(30, 3500, 5000)])
    assert c["status"] == "inflated" and c["regular"] == 4000 and c["real_off"] == 0.125


def test_price_raised_just_before_the_sale():
    """4,000 for weeks, up to 5,000 for three days, then "was 5,000": the usual price is still 4,000."""
    c = history.check([row(0, 4000), row(27, 5000), row(30, 3500, 5000)])
    assert c["status"] == "inflated" and c["regular"] == 4000


def test_small_rises_count_as_honest():
    assert history.check([row(0, 4900), row(30, 3500, 5000)])["status"] == "honest"  # within 5%


def test_unknown_without_enough_full_price_history():
    assert history.check([row(0, 3500, 5000)])["status"] == "unknown"  # reduced since first seen
    c = history.check([row(0, 4000), row(3, 3500, 5000)])  # only 3 days at full price
    assert c["status"] == "unknown" and c["regular"] is None


def test_only_the_month_before_counts():
    """A price from months ago doesn't set today's usual price."""
    rows = [row(0, 3000), row(100, 5000), row(130, 3500, 5000)]
    assert history.check(rows)["regular"] == 5000


def test_an_earlier_sale_isnt_the_usual_price():
    rows = [row(0, 5000), row(20, 2500, 5000), row(28, 5000), row(60, 3500, 5000)]
    c = history.check(rows)
    assert c["status"] == "honest" and c["regular"] == 5000


def test_deeper_cut_keeps_markdown_start():
    """30% off, then 50% off: one markdown, checked against the price before the first cut."""
    c = history.check([row(0, 4000), row(30, 3500, 5000), row(40, 2500, 5000)])
    assert c["since"] == at(30) and c["status"] == "inflated" and c["real_off"] == 0.375


# Lowest price


def test_lowest_price_needs_a_fortnight_and_a_higher_price():
    rows = [row(0, 5000), row(20, 3500, 5000)]
    s = history.stats(rows, at(0), at(21))
    assert s["low"] == 3500 and s["high"] == 5000 and s["low_at"] == at(20) and s["lowest_now"]
    assert not history.stats(rows, at(0), at(10))["lowest_now"]  # watched too short a time
    assert not history.stats([row(0, 5000)], at(0), at(60))["lowest_now"]  # never cost more
    assert not history.stats([row(0, 3000), row(20, 3500, 5000)], at(0), at(30))["lowest_now"]  # was cheaper before


# Saving products


def item(pid=1, price=5000.0, was=None, available=True, handle=None, title="Lawn Suit"):
    return {"id": pid, "handle": handle or f"suit-{pid}", "title": title, "image": None, "section": "women",
            "product_type": "Unstitched", "price": price, "was": was, "off": history.off(price, was), "available": available}


def prices_of(pid):
    return [(r["price"], r["was"]) for r in db.execute("SELECT price, was FROM prices WHERE slug = 'gul-ahmed' AND pid = ? ORDER BY at", (pid,))]


def test_save_records_only_price_changes():
    assert products.save("gul-ahmed", [item(1), item(2)], at(0), True) == 2
    assert products.save("gul-ahmed", [item(1), item(2, title="Renamed")], at(1), True) == 0
    assert db.execute("SELECT title FROM products WHERE pid = 2")[0]["title"] == "Renamed"
    assert products.save("gul-ahmed", [item(1, 4000.0), item(2)], at(2), True) == 1
    assert prices_of(1) == [(5000, None), (4000, None)] and prices_of(2) == [(5000, None)]


def test_save_runs_the_check_on_markdown():
    products.save("gul-ahmed", [item(1, 4000.0), item(2, 3500.0, 5000.0)], at(0), True)
    products.save("gul-ahmed", [item(1, 3500.0, 5000.0), item(2, 3500.0, 5000.0)], at(30), True)
    got = {r["pid"]: (r["check_status"], r["regular"]) for r in db.execute("SELECT pid, check_status, regular FROM products")}
    assert got == {1: ("inflated", 4000), 2: ("unknown", None)}
    products.save("gul-ahmed", [item(1, 5000.0), item(2, 3500.0, 5000.0)], at(40), True)  # back to full price
    assert db.execute("SELECT check_status FROM products WHERE pid = 1")[0]["check_status"] is None


def test_only_a_complete_read_marks_products_gone():
    products.save("gul-ahmed", [item(1), item(2)], at(0), True)
    products.save("gul-ahmed", [item(1)], at(1), False)
    assert db.execute("SELECT gone_at FROM products WHERE pid = 2")[0]["gone_at"] is None
    products.save("gul-ahmed", [item(1)], at(2), True)
    assert db.execute("SELECT gone_at FROM products WHERE pid = 2")[0]["gone_at"] == at(2)
    products.save("gul-ahmed", [item(1), item(2)], at(3), True)  # back in the shop
    assert db.execute("SELECT gone_at FROM products WHERE pid = 2")[0]["gone_at"] is None


def test_save_skips_products_without_id_or_handle_and_duplicates():
    assert products.save("gul-ahmed", [item(1), item(1), {**item(2), "handle": None}, {**item(3), "id": None}], at(0), True) == 1


# The API


def test_product_page_api():
    products.save("gul-ahmed", [item(1, 4000.0), item(2, 3000.0, 4000.0), item(3, 2000.0, 4000.0, available=False)], at(0), True)
    products.save("gul-ahmed", [item(1, 3500.0, 5000.0), item(2, 3000.0, 4000.0), item(3, 2000.0, 4000.0, available=False)], at(30), True)
    client = TestClient(app)
    p = client.get("/api/products/gul-ahmed/suit-1").json()
    assert p["brand_name"] == "Gul Ahmed" and p["url"] == "https://www.gulahmedshop.com/products/suit-1"
    assert p["off"] == 0.3 and not p["gone"]
    assert [h["price"] for h in p["history"]] == [4000, 3500]
    assert p["check"]["status"] == "inflated" and p["check"]["real_off"] == 0.125
    assert p["stats"]["low"] == 3500
    assert [m["handle"] for m in p["more"]] == ["suit-2"]  # in stock and reduced, not itself
    assert client.get("/api/products/gul-ahmed/nope").status_code == 404
    assert client.get("/api/products/not-a-brand/suit-1").status_code == 404

    listed = client.get("/api/products").json()
    assert listed["total"] == 2 and {p["handle"] for p in listed["products"]} == {"suit-1", "suit-2"}

    caught = client.get("/api/products/caught").json()["products"]
    assert [c["handle"] for c in caught] == ["suit-1"] and caught[0]["regular"] == 4000

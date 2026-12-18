from datetime import datetime, timezone
import asyncio

import httpx
from fastapi.testclient import TestClient

from app import collector, db, shopify
from app.brands import BY_SLUG
from app.main import app
from app.sales import summarise

GUL = BY_SLUG["gul-ahmed"]
CHARCOAL = BY_SLUG["charcoal"]


def product(title="Lawn Suit", price="3000", was="5000", available=True, ptype="Women", tags=(), pid=1, handle="lawn-suit"):
    return {
        "id": pid, "title": title, "handle": handle, "product_type": ptype, "tags": list(tags),
        "images": [{"src": "https://cdn.shopify.com/a.jpg?v=1"}],
        "variants": [{"price": price, "compare_at_price": was, "available": available}],
    }


def test_parse_reads_price_discount_and_link():
    p = shopify.parse(product(), GUL)
    assert p["price"] == 3000 and p["was"] == 5000 and p["off"] == 0.4
    assert p["url"] == "https://www.gulahmedshop.com/products/lawn-suit"
    assert p["image"] == "https://cdn.shopify.com/a.jpg?v=1&width=360"
    assert p["section"] == "women" and p["available"]


def test_parse_not_reduced():
    p = shopify.parse(product(was=None), GUL)
    assert p["off"] == 0 and p["was"] is None
    assert shopify.parse(product(was="2000"), GUL)["off"] == 0  # "was" below the price: not a discount


def test_parse_prefers_variants_in_stock():
    p = product()
    p["variants"] = [{"price": "1000", "compare_at_price": "5000", "available": False}, {"price": "4000", "compare_at_price": "5000", "available": True}]
    parsed = shopify.parse(p, GUL)
    assert parsed["price"] == 4000 and parsed["off"] == 0.2


def test_sections():
    assert shopify.section_of(product(title="Toddler Girl Shorts", ptype="Salt"), GUL) == "kids"
    assert shopify.section_of(product(title="Kurta", ptype="Men"), GUL) == "men"
    assert shopify.section_of(product(title="Kurta", ptype="Women"), GUL) == "women"  # "women" doesn't count as "men"
    assert shopify.section_of(product(title="Polo Shirt", ptype="Tops"), CHARCOAL) == "men"  # only dresses men


def test_clothes_only():
    assert shopify.parse(product(title="Printed Bed Sheet", ptype="Ideas Home"), GUL) is None
    assert shopify.parse(product(title="Oud Eau de Parfum", ptype="Fragrances"), GUL) is None
    assert shopify.parse(product(title="Girls Sandals", ptype="Footwear"), GUL) is None
    assert shopify.parse(product(title="Embroidered Kurta", ptype="Women", tags=("matching bag",)), GUL) is not None
    assert shopify.parse(product(title="Jogger Trousers", ptype="Men"), GUL) is not None

def items(n, off, total):
    return [{"id": i, "title": f"x{i}", "url": "", "image": None, "section": "women", "price": 1000.0, "was": 1000 / (1 - off) if i < n else None,
             "off": off if i < n else 0.0, "available": True} for i in range(total)]


def test_summary_sale_few_none():
    s = summarise(GUL, items(30, 0.4, 100))
    assert (s["status"], s["on_sale_items"], s["max_off"], s["typical_off"], s["share"]) == ("sale", 30, 40, 40, 0.3)
    assert s["sections"] == [{"name": "women", "items": 30, "max_off": 40}]
    assert {"from": 40, "to": 50, "items": 30} in s["buckets"]
    assert summarise(GUL, items(5, 0.4, 100))["status"] == "few"
    assert summarise(GUL, items(25, 0.4, 1000))["status"] == "few"  # 2.5%: an outlet rack, not a sale
    assert summarise(GUL, items(0, 0, 100))["status"] == "none"


def test_summary_ignores_wrong_original_prices():
    found = items(30, 0.4, 100)
    found[0]["off"] = 0.97  # a mistyped "was" price
    assert summarise(GUL, found)["max_off"] == 40


def test_sale_periods():
    db.record_sale("gul-ahmed", True, 40, "2026-12-01T00:00:00+00:00")
    db.save_summary("gul-ahmed", {}, "2026-12-01T00:00:00+00:00")
    db.record_sale("gul-ahmed", True, 60, "2026-12-02T00:00:00+00:00")
    db.record_sale("gul-ahmed", False, 0, "2026-12-03T00:00:00+00:00")
    [p] = db.sale_periods("gul-ahmed")
    assert p == {"slug": "gul-ahmed", "started_at": "2026-12-01T00:00:00+00:00", "ended_at": "2026-12-03T00:00:00+00:00", "max_off": 60, "first_check": True}
    db.record_sale("gul-ahmed", True, 30, "2026-12-10T00:00:00+00:00")
    assert db.sale_periods("gul-ahmed")[0]["first_check"] is False  # seen starting
    assert db.current_sales()["gul-ahmed"]["started_at"] == "2026-12-10T00:00:00+00:00"


def shop(pages):
    """A fake Shopify shop serving the given pages of products."""
    def handler(request: httpx.Request) -> httpx.Response:
        page = int(request.url.params["page"])
        return httpx.Response(200, json={"products": pages[page - 1] if page <= len(pages) else []})
    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


def test_check_saves_and_api_serves(monkeypatch):
    monkeypatch.setattr(shopify, "PAGE_SIZE", 2)
    monkeypatch.setattr(collector.settings, "request_delay_seconds", 0)
    pages = [[product(pid=1, handle="a"), product(pid=2, handle="b", price="1000", was="4000")], [product(pid=3, handle="c", was=None)]]

    async def run():
        async with shop(pages) as client:
            await collector.check(client, GUL)
    asyncio.run(run())

    client = TestClient(app)  # no "with": the background job doesn't start
    sales = client.get("/api/sales").json()
    first = sales["brands"][0]
    assert first["slug"] == "gul-ahmed" and first["sale"]["on_sale_items"] == 2 and first["sale"]["max_off"] == 75
    assert "deals" not in first["sale"] and sales["checked_at"]
    assert all(b["sale"] is None for b in sales["brands"][1:])

    deals = client.get("/api/deals").json()["deals"]
    assert [d["off"] for d in deals] == [0.75, 0.4] and deals[0]["brand_name"] == "Gul Ahmed"
    assert client.get("/api/deals?section=men").json()["deals"] == []

    page = client.get("/api/brands/gul-ahmed").json()
    assert len(page["deals"]) == 2 and page["history"] == []  # 2 reduced of 3 is a sale, but under 20 items: "few"
    assert client.get("/api/brands/nope").status_code == 404


def test_failure_keeps_last_sale():
    db.save_summary("charcoal", {"status": "sale", "max_off": 50, "deals": []}, "2026-12-01T00:00:00+00:00")
    db.save_failure("charcoal", "ConnectError: down", "2026-12-01T06:00:00+00:00")
    s = db.statuses()["charcoal"]
    assert s["summary"]["max_off"] == 50 and s["error"] and s["checked_at"] == "2026-12-01T00:00:00+00:00"


def test_waits_when_asked_to_slow_down(monkeypatch):
    monkeypatch.setattr(shopify, "PAGE_SIZE", 2)
    monkeypatch.setattr(shopify.settings, "slow_down_seconds", 0)
    calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request.url.params["page"])
        if len(calls) == 1:
            return httpx.Response(429, headers={"Retry-After": "0"})
        return httpx.Response(200, json={"products": [product(pid=1, handle="a")]})

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return await shopify.products(client, GUL)
    found, complete = asyncio.run(run())
    assert len(found) == 1 and complete and calls == ["1", "1"]


def test_keeps_pages_read_when_told_to_stop(monkeypatch):
    monkeypatch.setattr(shopify, "PAGE_SIZE", 1)
    monkeypatch.setattr(shopify.settings, "slow_down_seconds", 0)
    monkeypatch.setattr(shopify.settings, "request_delay_seconds", 0)

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.params["page"] == "1":
            return httpx.Response(200, json={"products": [product(pid=1, handle="a")]})
        return httpx.Response(429)

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return await shopify.products(client, GUL)
    found, complete = asyncio.run(run())
    assert len(found) == 1 and not complete


def test_clean_title():
    assert shopify.clean_title("BLUE JAMAWAR TROUSERS | JJLT-S-JPWT-23-576") == "Blue Jamawar Trousers"
    assert shopify.clean_title("PINK LAWN TROUSERS | JJLT-S-24-365") == "Pink Lawn Trousers"
    assert shopify.clean_title("Junior Girl Pink Printed Trouser") == "Junior Girl Pink Printed Trouser"  # already fine


def test_queue_puts_unread_brands_first():
    now = datetime(2026, 12, 18, 12, tzinfo=timezone.utc)
    tried = {"gul-ahmed": "2026-12-18T00:00:00+00:00", "limelight": "2026-12-18T11:00:00+00:00"}  # limelight: not due
    q = [b.slug for b in collector.queue(tried, now)]
    assert "limelight" not in q and q[-1] == "gul-ahmed" and q[0] != "gul-ahmed"


def test_link_only_brands_have_their_own_page_addresses():
    from app.brands import ELSEWHERE
    slugs = [e.slug for e in ELSEWHERE]
    assert "khaadi" in slugs and "cotton-cotton" in slugs
    assert len(set(slugs)) == len(slugs) and not set(slugs) & set(BY_SLUG)


def test_brands_say_where_their_shops_are(monkeypatch):
    """A brand's cities come from the saved store lists; one we couldn't read says None, never []. The filter
    offers only cities where two or more brands have a shop, biggest first."""
    from app import stores

    saved = {"checked": "2026-12-18", "brands": {
        "gul-ahmed": {"shops": True, "cities": ["Karachi", "Lahore", "Quetta"], "source": "https://www.gulahmedshop.com/pages/store-locator"},
        "limelight": {"shops": True, "cities": ["Karachi", "Lahore"]},
        "outfitters": {"shops": True, "cities": []},
        "roheenaz": {"shops": False, "cities": [], "source": "https://roheenaz.com/pages/faqs: \"online-only\""},
    }}
    monkeypatch.setattr(stores, "_saved", lambda: saved)
    body = TestClient(app).get("/api/sales").json()
    by_slug = {b["slug"]: b for b in body["brands"]}
    assert by_slug["gul-ahmed"]["cities"] == ["Karachi", "Lahore", "Quetta"]
    assert by_slug["outfitters"]["cities"] is None and by_slug["engine"]["cities"] is None
    # Shops of its own, online only, or not known: no store list is not the same as online only.
    assert [by_slug[s]["shops"] for s in ("outfitters", "roheenaz", "engine")] == [True, False, None]
    # The store list is linked only when it's a page, not a note about where we read something.
    assert by_slug["gul-ahmed"]["store_page"] == "https://www.gulahmedshop.com/pages/store-locator"
    assert by_slug["roheenaz"]["store_page"] is None
    assert body["cities"] == ["Karachi", "Lahore"]
    assert body["stores_checked"] == "2026-12-18"

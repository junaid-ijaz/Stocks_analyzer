"""Prices: stored copy served at once, fetched fresh in the background, one fetch shared."""

import asyncio
from datetime import datetime, timedelta, timezone

import pytest

from app import db, psx, service
from app.analysis.common import PKT
from app.config import settings

PATH = "/indices/TEST"


@pytest.fixture(autouse=True)
def store(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "db_path", tmp_path / "t.sqlite3")
    monkeypatch.setattr(db, "_conn", None)
    monkeypatch.setattr(settings, "request_delay_seconds", 0)
    monkeypatch.setattr(psx, "_inflight", {})


def store_page(body: str, age_minutes: float) -> None:
    fetched = datetime.now(timezone.utc) - timedelta(minutes=age_minutes)
    db.execute("INSERT OR REPLACE INTO page_cache (url, fetched_at, body) VALUES (?, ?, ?)", (psx.BASE_URL + PATH, fetched.isoformat(), body))


class FakePSX:
    """Stands in for the PSX site: counts requests, and can be held until released."""

    def __init__(self, body="fresh", status=200):
        self.calls, self.body, self.status = 0, body, status
        self.release = asyncio.Event()
        self.release.set()

    async def get(self, path):
        self.calls += 1
        await self.release.wait()
        return type("Resp", (), {"status_code": self.status, "text": self.body})()


def test_fresh_copy_is_used_without_asking_psx(monkeypatch):
    site = FakePSX()
    monkeypatch.setattr(psx, "client", lambda: site)
    store_page("stored", age_minutes=1)
    assert asyncio.run(psx.fetch(PATH, 5)) == "stored" and site.calls == 0


def test_old_copy_served_at_once_and_refreshed_behind(monkeypatch):
    site = FakePSX()
    site.release.clear()
    monkeypatch.setattr(psx, "client", lambda: site)
    store_page("stored", age_minutes=30)

    async def run():
        # Returns the stored copy even though PSX hasn't answered yet.
        assert await asyncio.wait_for(psx.fetch(PATH, 5, stale_ok=True), 1) == "stored"
        assert psx.updating(PATH)
        site.release.set()
        await psx._inflight[PATH]
        assert not psx.updating(PATH)

    asyncio.run(run())
    assert db.get_cached_page(psx.BASE_URL + PATH, 5) == "fresh"


def test_old_copy_without_stale_ok_waits_for_fresh(monkeypatch):
    monkeypatch.setattr(psx, "client", lambda: FakePSX())
    store_page("stored", age_minutes=30)
    assert asyncio.run(psx.fetch(PATH, 5)) == "fresh"


def test_people_asking_at_once_share_one_request(monkeypatch):
    site = FakePSX()
    monkeypatch.setattr(psx, "client", lambda: site)

    async def run():
        return await asyncio.gather(*(psx.fetch(PATH, 5) for _ in range(5)))

    assert asyncio.run(run()) == ["fresh"] * 5 and site.calls == 1


def test_failed_fetch_reports_error(monkeypatch):
    monkeypatch.setattr(psx, "client", lambda: FakePSX(status=503))
    with pytest.raises(psx.PSXError):
        asyncio.run(psx.fetch(PATH, 5))
    assert not psx.updating(PATH)


def test_refresh_at_most_once_a_minute(monkeypatch):
    site = FakePSX()
    monkeypatch.setattr(psx, "client", lambda: site)
    store_page("stored", age_minutes=0.2)
    assert asyncio.run(psx.refresh(PATH, 60)) is False and site.calls == 0
    store_page("stored", age_minutes=2)
    assert asyncio.run(psx.refresh(PATH, 60)) is True and site.calls == 1


def test_urgent_request_goes_before_waiting_background_ones(monkeypatch):
    order = []

    class Site:
        async def get(self, path):
            order.append(path)
            await asyncio.sleep(0.01)
            return type("Resp", (), {"status_code": 200, "text": path})()

    monkeypatch.setattr(psx, "client", lambda: Site())

    async def run():
        background = [asyncio.create_task(psx._get(f"/company/{i}")) for i in range(3)]
        await asyncio.sleep(0)  # the first background request has the lock
        urgent = asyncio.create_task(psx._get("/indices/ALLSHR", urgent=True))
        await asyncio.gather(*background, urgent)

    asyncio.run(run())
    assert order.index("/indices/ALLSHR") <= 1  # right after the one already under way


def test_prices_closed():
    assert service.prices_closed(datetime(2026, 12, 12, 11, 0, tzinfo=PKT))  # Saturday
    assert service.prices_closed(datetime(2026, 12, 14, 8, 0, tzinfo=PKT))  # Monday, before the open
    assert service.prices_closed(datetime(2026, 12, 14, 17, 30, tzinfo=PKT))  # Monday evening
    assert not service.prices_closed(datetime(2026, 12, 14, 11, 0, tzinfo=PKT))


def test_market_overview_reuses_work_until_data_changes(monkeypatch):
    from app.parser import IndexRow

    calls = []

    async def index(_, **__):
        return [IndexRow("AAA", "A", 10.0, 10.0, 0.0, 0.0, 1.0, 0.0, 100.0)]

    def rows(r, shariah, required):
        calls.append(1)
        return [{"symbol": "AAA"}]

    monkeypatch.setattr(psx, "get_index", index)
    monkeypatch.setattr(service, "_market_rows", rows)
    monkeypatch.setattr(service, "_market_cache", {})
    asyncio.run(service.market_overview("all", 0.15))
    asyncio.run(service.market_overview("all", 0.15))
    assert len(calls) == 1
    db.bump_data_version()  # e.g. a company's page was loaded again
    out = asyncio.run(service.market_overview("all", 0.15))
    assert len(calls) == 2 and out["prices"]["updating"] is False


def test_index_page_parsed_once_per_copy(monkeypatch):
    calls = []
    real = psx.parse_index

    def counting(html):
        calls.append(1)
        return real(html)

    monkeypatch.setattr(psx, "parse_index", counting)
    monkeypatch.setattr(psx, "_parsed", {})
    html = open("tests/fixtures/index_KSE100.html").read()
    db.put_cached_page(psx.BASE_URL + "/indices/KSE100", html)
    a = asyncio.run(psx.get_index("KSE100"))
    b = asyncio.run(psx.get_index("KSE100"))
    assert a == b and a is not b and len(calls) == 1


def test_new_prices_rebuild_tables_then_tell_open_pages(monkeypatch):
    from app import live
    from app.parser import IndexRow

    built = []

    async def index(_, **__):
        return [IndexRow("AAA", "A", 10.0, 10.0, 0.0, 0.0, 1.0, 0.0, 100.0)]

    def rows(r, shariah, required):
        built.append(required)
        return [{"symbol": "AAA"}]

    monkeypatch.setattr(psx, "get_index", index)
    monkeypatch.setattr(service, "_market_rows", rows)
    monkeypatch.setattr(service, "_market_cache", {})
    monkeypatch.setattr(service, "_stale_groups", set())
    monkeypatch.setattr(service, "SETTLE_SECONDS", 0)

    async def run():
        monkeypatch.setattr(service, "_rebuild_now", asyncio.Event())
        page = live.subscribe()
        keeper = asyncio.create_task(service.keep_markets_ready())
        first = [await asyncio.wait_for(page.get(), 1) for _ in service.GROUPS]  # all built at startup
        built.clear()
        db.put_cached_page(psx.BASE_URL + psx.index_path("KSE30"), "new prices")  # fresh KSE-30 prices landed
        service._on_fetch(psx.index_path("KSE30"))
        message = await asyncio.wait_for(page.get(), 1)
        keeper.cancel()
        live.unsubscribe(page)
        return first, message

    first, message = asyncio.run(run())
    assert sorted(m["group"] for m in first) == sorted(service.GROUPS)
    assert message["group"] == "kse30" and "as_of" in message["prices"]
    # Only KSE-30 was built again, and before telling anyone, so the page's reload finds it ready.
    assert built == [settings.cost_of_equity]


def test_stream_sends_current_state_then_its_groups_changes(monkeypatch):
    from app import live, main

    async def run():
        resp = await main.market_stream("kse30")
        events = resp.body_iterator
        assert (await anext(events)).startswith("retry:")
        now = await anext(events)
        live.publish({"group": "all", "prices": {"as_of": "other group"}})
        live.publish({"group": "kse30", "prices": {"as_of": "x"}})
        nxt = await asyncio.wait_for(anext(events), 1)
        await events.aclose()
        return now, nxt, live.listening()

    now, nxt, left = asyncio.run(run())
    assert now.startswith("event: prices\ndata: {") and '"market_closed"' in now
    assert nxt == 'event: prices\ndata: {"as_of": "x"}\n\n'
    assert left == 0  # a closed page stops listening


def test_groups_take_prices_from_all_shares_and_weights_from_their_own_page(monkeypatch):
    from app.parser import IndexRow

    pages = {
        "ALLSHR": [IndexRow("AAA", "A", 9.0, 10.0, 1.0, 11.1, 0.5, 100.0, 1e6), IndexRow("BBB", "B", 5.0, 5.0, 0.0, 0.0, 0.1, 50.0, 1e5)],
        # The KSE-30 page is hours old: old price, but it has the weight in KSE-30.
        "KSE30": [IndexRow("AAA", "A", 9.0, 9.0, 0.0, 0.0, 30.0, 1.0, 1e6)],
    }

    async def index(name, **__):
        return pages[name]

    monkeypatch.setattr(psx, "get_index", index)
    [row] = asyncio.run(service.group_rows("kse30"))
    assert (row.symbol, row.price, row.change_pct, row.weight_pct) == ("AAA", 10.0, 11.1, 30.0)
    assert [r.symbol for r in asyncio.run(service.group_rows("all"))] == ["AAA", "BBB"]


def test_new_prices_make_every_group_stale_but_members_only_their_own(monkeypatch):
    monkeypatch.setattr(service, "_stale_groups", set())
    monkeypatch.setattr(service, "_rebuild_now", asyncio.Event())
    service._on_fetch(service.PRICES_PATH)
    assert service._stale_groups == set(service.GROUPS)
    service._stale_groups.clear()
    service._on_fetch(psx.index_path("KSE100"))
    assert service._stale_groups == {"kse100"}

import asyncio

import httpx
import pytest

from app import metals


@pytest.fixture(autouse=True)
def fresh(monkeypatch):
    monkeypatch.setattr(metals, "_last", None)
    monkeypatch.setattr(metals, "_next_try", 0.0)
    monkeypatch.setattr(metals, "_lock", asyncio.Lock())


def test_per_tola():
    # One troy ounce is 31.1035 g and a tola 11.664 g, so a tola is 0.375 oz.
    assert metals.per_tola(3000, 280) == pytest.approx(3000 * 0.37501 * 280, rel=1e-4)


def answer(calls, fail=False):
    async def fake():
        calls.append(1)
        if fail:
            raise httpx.ConnectError("down")
        return {"gold_per_tola": 400000 + len(calls)}
    return fake


def test_caches_for_an_hour(monkeypatch):
    calls = []
    monkeypatch.setattr(metals, "_fetch", answer(calls))
    first = asyncio.run(metals.prices())
    assert asyncio.run(metals.prices()) == first
    assert len(calls) == 1
    monkeypatch.setattr(metals, "_next_try", 0.0)  # an hour later
    assert asyncio.run(metals.prices())["gold_per_tola"] == 400002


def test_keeps_last_good_prices_when_sources_fail(monkeypatch):
    calls = []
    monkeypatch.setattr(metals, "_fetch", answer(calls))
    good = asyncio.run(metals.prices())
    monkeypatch.setattr(metals, "_next_try", 0.0)
    monkeypatch.setattr(metals, "_fetch", answer(calls, fail=True))
    assert asyncio.run(metals.prices()) == good
    assert asyncio.run(metals.prices()) == good
    assert len(calls) == 2  # waits before asking the failing sources again


def test_nothing_before_the_first_success(monkeypatch):
    monkeypatch.setattr(metals, "_fetch", answer([], fail=True))
    assert asyncio.run(metals.prices()) is None


def test_rejects_unlikely_prices(monkeypatch):
    def handler(request):
        if "er-api" in request.url.host:
            return httpx.Response(200, json={"rates": {"PKR": 0}})
        return httpx.Response(200, json={"price": 3000})
    real = httpx.AsyncClient
    monkeypatch.setattr(metals.httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(handler), **kw))
    with pytest.raises(ValueError):
        asyncio.run(metals._fetch())

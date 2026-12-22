import json

import pytest
from fastapi.testclient import TestClient

from app import db, price_alerts, products, push, visits
from app.config import settings
from app.main import app
from tests.test_alerts import outbox, signed_in_client

FCM = "https://fcm.googleapis.com/fcm/send/abc123"


def shop(price, available=True, when="2026-12-01T00:00:00+00:00"):
    item = {"id": 7, "handle": "lawn-suit", "title": "Lawn Suit | AB-12-34", "image": "https://x.pk/a.jpg", "section": "women",
            "product_type": "Unstitched", "price": price, "was": 5000.0 if price < 5000 else None, "available": available}
    products.save("engine", [item], when, True)


@pytest.fixture
def user(monkeypatch):
    shop(5000.0)
    return signed_in_client(monkeypatch)


def pushes():
    return [json.loads(r["payload"]) for r in db.execute("SELECT payload FROM push_outbox ORDER BY id")]


def test_set_and_check_rules(user):
    assert user.put("/api/products/engine/lawn-suit/alert", json={"target": 5000}).status_code == 422  # must be below today's
    assert user.put("/api/products/engine/lawn-suit/alert", json={"target": 0}).status_code == 422
    assert user.put("/api/products/engine/nope/alert", json={"target": 10}).status_code == 404
    r = user.put("/api/products/engine/lawn-suit/alert", json={"target": 3000})
    assert r.status_code == 200 and r.json()["price_alerts"][0]["target"] == 3000
    assert user.get("/api/me").json()["price_alerts"][0]["title"] == "Lawn Suit | AB-12-34"
    user.post("/api/push/subscribe", json={"endpoint": FCM, "keys": {"p256dh": "k", "auth": "a"}})  # push off: 503
    settings.vapid_public_key, settings.vapid_private_key = "pub", "priv"
    try:
        assert user.post("/api/push/subscribe", json={"endpoint": FCM, "keys": {"p256dh": "k", "auth": "a"}}).json() == {"push_devices": 1}
    finally:
        settings.vapid_public_key = settings.vapid_private_key = ""

    shop(3500.0); assert price_alerts.check("engine") == 0          # not low enough
    shop(3000.0); assert price_alerts.check("engine") == 1          # at the target: told
    assert price_alerts.check("engine") == 0                         # same price again: not twice
    shop(2800.0); assert price_alerts.check("engine") == 1          # lower still: told again
    shop(4000.0); price_alerts.check("engine")                       # back up...
    shop(2900.0); assert price_alerts.check("engine") == 1          # ...and down again: new
    shop(2000.0, available=False); assert price_alerts.check("engine") == 0  # sold out: not worth telling
    mails = outbox()
    assert len(mails) == 3 and mails[0]["subject"] == "Price drop: Lawn Suit is now Rs 3,000" and "/p/engine/lawn-suit" in mails[0]["text"]
    assert len(pushes()) == 3 and pushes()[0]["url"].endswith("/p/engine/lawn-suit")


def test_stop_link_and_remove(user):
    user.put("/api/products/engine/lawn-suit/alert", json={"target": 3000})
    token = db.execute("SELECT token FROM product_alerts")[0]["token"]
    assert TestClient(app).post("/api/alerts/stop", json={"token": token}).json() == {"brand": "Lawn Suit"}
    user.put("/api/products/engine/lawn-suit/alert", json={"target": 3000})
    assert user.delete("/api/products/engine/lawn-suit/alert").json() == {"price_alerts": []}
    assert TestClient(app).put("/api/products/engine/lawn-suit/alert", json={"target": 3000}).status_code == 401


def test_push_only_to_real_push_services_and_gone_devices_are_dropped(user, monkeypatch):
    monkeypatch.setattr(settings, "vapid_public_key", "pub")
    monkeypatch.setattr(settings, "vapid_private_key", "priv")
    for bad in ["http://fcm.googleapis.com/x", "https://evil.example/x", "https://fcm.googleapis.com.evil.example/x"]:
        assert user.post("/api/push/subscribe", json={"endpoint": bad, "keys": {"p256dh": "k", "auth": "a"}}).status_code == 422
    user.post("/api/push/subscribe", json={"endpoint": FCM, "keys": {"p256dh": "k", "auth": "a"}})
    user.post("/api/push/subscribe", json={"endpoint": "https://web.push.apple.com/xyz", "keys": {"p256dh": "k", "auth": "a"}})
    from pywebpush import WebPushException

    class Gone:
        status_code = 410

    sent = []

    def fake_send(sub, payload):
        if "apple" in sub["endpoint"]:
            raise WebPushException("gone", response=Gone())
        sent.append(sub["endpoint"])

    monkeypatch.setattr(push, "_send", fake_send)
    assert user.post("/api/push/test").json() == {"queued": 2}
    assert sent == [FCM]
    assert user.get("/api/me").json()["push_devices"] == 1  # the gone one is forgotten
    user.post("/api/push/unsubscribe", json={"endpoint": FCM})
    assert user.get("/api/me").json()["push_devices"] == 0


def test_app_numbers_and_weeks():
    c = TestClient(app)
    ua = {"User-Agent": "Mozilla/5.0 (Linux; Android 14) Mobile"}
    c.post("/api/track", json={"visitor": "visitor-aaaa", "session": "session-111", "path": "/", "standalone": True}, headers=ua)
    for kind in ["install_prompt", "installed", "push_on", "nonsense"]:
        assert c.post("/api/track/event", json={"visitor": "visitor-aaaa", "kind": kind}, headers=ua).status_code == 204
    numbers = visits.app_numbers("2000-01-01")
    assert (numbers["installs"], numbers["install_prompts"], numbers["app_visitors"], numbers["push_on"]) == (1, 1, 1, 1)
    weeks = visits.weekly(8)
    assert len(weeks) == 8 and weeks[-1]["app_visitors"] == 1 and weeks[-1]["installs"] == 1
    assert visits.journeys(7, 10)[0]["app"] is True

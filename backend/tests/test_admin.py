from fastapi.testclient import TestClient

import pytest

from app import admin, suggestions, visits
from app.config import settings
from app.main import app
from tests.test_alerts import signed_in_client

PHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148"


def view(c, visitor, session, path, referrer=None, ua=PHONE):
    return c.post("/api/track", json={"visitor": visitor, "session": session, "path": path, "title": path, "referrer": referrer},
                  headers={"User-Agent": ua, "Host": "fairlightvalue.com"})


@pytest.fixture(autouse=True)
def admin_login(monkeypatch):
    monkeypatch.setattr(settings, "admin_username", "boss")
    monkeypatch.setattr(settings, "admin_password_hash", admin.hash_password("correct horse battery"))
    monkeypatch.setattr(admin, "_failures", [])


def admin_client():
    c = TestClient(app)
    token = c.post("/api/admin/login", json={"username": "boss", "password": "correct horse battery"}).json()["token"]
    c.headers["Authorization"] = f"Bearer {token}"
    return c


def test_admin_needs_its_own_login(monkeypatch):
    assert TestClient(app).get("/api/admin/overview").status_code == 401
    assert signed_in_client(monkeypatch).get("/api/admin/overview").status_code == 401  # a Google sign-in isn't enough
    c = TestClient(app)
    assert c.post("/api/admin/login", json={"username": "boss", "password": "wrong"}).status_code == 401
    assert c.post("/api/admin/login", json={"username": "someone", "password": "correct horse battery"}).status_code == 401
    a = admin_client()
    assert a.get("/api/admin/overview").status_code == 200
    assert "correct horse" not in settings.admin_password_hash and db_has_no_raw_token(a)
    a.post("/api/admin/logout")
    assert a.get("/api/admin/overview").status_code == 401


def db_has_no_raw_token(c) -> bool:
    from app import db
    return db.execute("SELECT token_hash FROM admin_sessions")[0]["token_hash"] != c.headers["Authorization"][7:]


def test_admin_login_locks_after_many_wrong_passwords():
    c = TestClient(app)
    for _ in range(admin.MAX_FAILURES):
        assert c.post("/api/admin/login", json={"username": "boss", "password": "guess"}).status_code == 401
    assert c.post("/api/admin/login", json={"username": "boss", "password": "correct horse battery"}).status_code == 429


def test_admin_login_off_until_set_up(monkeypatch):
    monkeypatch.setattr(settings, "admin_password_hash", "")
    assert TestClient(app).post("/api/admin/login", json={"username": "boss", "password": ""}).status_code == 503


def test_visits_journeys_and_what_is_left_out():
    c = TestClient(app)
    assert view(c, "visitor-aaaa", "session-111", "/", "https://www.google.com/search?q=sale").status_code == 204
    view(c, "visitor-aaaa", "session-111", "/brands/engine")
    view(c, "visitor-aaaa", "session-111", "/alerts/off?token=secret123&x=1", "https://fairlightvalue.com/")
    view(c, "visitor-bbbb", "session-222", "/deals?utm_source=whatsapp", ua="Mozilla/5.0 (Windows NT 10.0)")
    view(c, "visitor-cccc", "session-333", "/", ua="Googlebot/2.1")  # a bot
    view(c, "visitor-aaaa", "session-111", "/admin")  # our own pages
    view(c, "x", "session-444", "/")  # malformed id
    a = admin_client()
    o = a.get("/api/admin/overview").json()
    assert o["totals"] == {"visitors": 2, "sessions": 2, "page_views": 4, "returning": 0, "bounced": 1}
    assert {r["name"] for r in o["referrers"]} == {"google.com", "Direct or unknown"}
    assert o["sources"] == [{"name": "whatsapp", "visitors": 1, "views": 1}]
    assert {d["name"] for d in o["devices"]} == {"mobile", "desktop"}
    j = {x["session"]: x for x in a.get("/api/admin/journeys").json()["journeys"]}
    assert [s["path"] for s in j["session-111"]["steps"]] == ["/", "/brands/engine", "/alerts/off?x=1"]  # token never kept
    assert j["session-111"]["referrer"] == "google.com" and j["session-111"]["device"] == "mobile"
    assert len(a.get("/api/admin/journeys", params={"visitor": "visitor-bbbb"}).json()["journeys"]) == 1
    visits.tidy()  # nothing old yet
    assert a.get("/api/admin/overview").json()["totals"]["page_views"] == 4


def test_suggestions_list_and_done():
    assert suggestions.suggest("Kurta Co", "kurtaco-example.pk")["status"] == "added"
    a = admin_client()
    rows = a.get("/api/admin/suggestions").json()["suggestions"]
    assert [r["key"] for r in rows] == ["kurtaco-example.pk"]
    assert a.post("/api/admin/suggestions/check", json={"key": "elsewhere.com"}).json()["ok"] is False  # only listed ones
    assert a.post("/api/admin/suggestions/done", json={"key": "kurtaco-example.pk"}).json() == {"suggestions": []}
    assert a.post("/api/admin/suggestions/done", json={"key": "kurtaco-example.pk"}).status_code == 404

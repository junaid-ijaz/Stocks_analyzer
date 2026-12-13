import time

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient

from app import accounts, alerts, db, psx
from app.config import settings
from app.main import app
from app.parser import IndexRow

PRICES = {"AAA": 100.0, "BBB": 50.0}


@pytest.fixture(autouse=True)
def site(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "db_path", tmp_path / "t.sqlite3")
    monkeypatch.setattr(db, "_conn", None)
    for k, v in {"firebase_project_id": "proj", "site_url": "http://localhost:3000", "smtp_user": "", "smtp_password": ""}.items():
        monkeypatch.setattr(settings, k, v)

    async def index(_, **__):
        return [IndexRow(s, s, p, p, 0.0, 0.0, 1.0, 0.0, 100.0) for s, p in PRICES.items()]

    monkeypatch.setattr(psx, "get_index", index)
    monkeypatch.setattr(accounts, "signing_key", lambda _: KEY.public_key())


def new_client():
    return TestClient(app, base_url="http://localhost:3000", follow_redirects=False)


KEY, WRONG_KEY = (rsa.generate_private_key(public_exponent=65537, key_size=2048) for _ in range(2))


def make_token(sub="1", key=KEY, alg="RS256", **claims):
    now = int(time.time())
    return jwt.encode({
        "iss": "https://securetoken.google.com/proj", "aud": "proj", "iat": now, "exp": now + 3600, "auth_time": now, "sub": f"fb{sub}", "name": f"User {sub}", "email": f"u{sub}@x.com",
        "email_verified": True, "firebase": {"sign_in_provider": "google.com", "identities": {"google.com": [sub]}}, **claims,
    }, key, alg)


def sign_in(monkeypatch, sub="1", **claims):
    c = new_client()
    return c, c.post("/api/auth/login", json={"token": make_token(sub, **claims)})


def test_sign_in_and_out(monkeypatch):
    c, r = sign_in(monkeypatch)
    cookie = r.headers["set-cookie"]
    assert r.status_code == 204 and "HttpOnly" in cookie and "samesite=lax" in cookie.lower()
    assert c.get("/api/me").json()["user"] == {"name": "User 1", "email": "u1@x.com", "email_alerts": True}
    token = c.cookies["session"]
    assert token not in str([tuple(x) for x in db.execute("SELECT * FROM sessions")])  # only its hash is kept
    c.post("/api/auth/logout")
    again = new_client()
    again.cookies.set("session", token)
    assert again.get("/api/me").json()["user"] is None


NOW = time.time()


@pytest.mark.parametrize("claims", [
    {"aud": "other"}, {"iss": "https://securetoken.google.com/other"}, {"exp": NOW - 600}, {"auth_time": NOW - 3600}, {"auth_time": None}, {"email_verified": False}, {"email": ""},
    {"firebase": {"sign_in_provider": "password", "identities": {"google.com": ["1"]}}}, {"firebase": {"sign_in_provider": "google.com"}}, {"key": WRONG_KEY}, {"key": "x" * 40, "alg": "HS256"}, {"key": None, "alg": "none"},
])
def test_bad_tokens_refused(monkeypatch, claims):
    c, r = sign_in(monkeypatch, **claims)
    assert r.status_code == 401 and "session" not in c.cookies and not db.execute("SELECT 1 FROM users")


def test_rubbish_token_refused(monkeypatch):
    monkeypatch.undo()  # the real key lookup; a token this broken never gets as far as the network
    for t in ("", "abc", "a.b.c"):
        with pytest.raises(ValueError):
            accounts.check_token(t)


def test_google_unreachable(monkeypatch):
    def down(_):
        raise jwt.PyJWKClientConnectionError("down")
    monkeypatch.setattr(accounts, "signing_key", down)
    assert sign_in(monkeypatch)[1].status_code == 502


def test_another_site_cannot_sign_you_in():
    assert new_client().post("/api/auth/login", json={"token": make_token()}, headers={"Origin": "https://evil.com"}).status_code == 403


def test_same_person_keeps_one_account(monkeypatch):
    sign_in(monkeypatch)
    sign_in(monkeypatch, email="new@x.com")
    assert [r["email"] for r in db.execute("SELECT email FROM users")] == ["new@x.com"]


def test_expired_session(monkeypatch):
    c, _ = sign_in(monkeypatch)
    db.execute("UPDATE sessions SET expires_at = '2020-01-01T00:00:00+00:00'")
    assert c.get("/api/me").json()["user"] is None


def test_everything_needs_sign_in():
    c = new_client()
    for method, path, body in [("GET", "/api/watchlist", None), ("PUT", "/api/watchlist/AAA", None), ("DELETE", "/api/watchlist/AAA", None), ("POST", "/api/alerts", {"symbol": "AAA", "target": 1}),
                               ("POST", "/api/alerts/seen", None), ("DELETE", "/api/alerts/1", None), ("PATCH", "/api/me", {"email_alerts": False}), ("DELETE", "/api/me", None)]:
        assert c.request(method, path, json=body).status_code == 401, path


def test_other_sites_cannot_make_changes(monkeypatch):
    c, _ = sign_in(monkeypatch)
    assert c.put("/api/watchlist/AAA", headers={"Origin": "https://evil.com"}).status_code == 403
    assert c.put("/api/watchlist/AAA", headers={"Origin": "http://localhost:3000"}).status_code == 204


def test_watchlist(monkeypatch):
    c, _ = sign_in(monkeypatch)
    assert c.put("/api/watchlist/aaa").status_code == c.put("/api/watchlist/AAA").status_code == 204
    assert c.put("/api/watchlist/NOPE").status_code == 404
    assert c.get("/api/me").json()["watchlist"] == ["AAA"]
    assert [r["price"] for r in c.get("/api/watchlist").json()] == [100.0]
    other, _ = sign_in(monkeypatch, "2")
    assert other.get("/api/me").json()["watchlist"] == []
    c.delete("/api/watchlist/AAA")
    assert c.get("/api/watchlist").json() == []


def test_alert_direction_and_limits(monkeypatch):
    c, _ = sign_in(monkeypatch)
    add = lambda target, symbol="AAA": c.post("/api/alerts", json={"symbol": symbol, "target": target})
    assert add(120).json()["direction"] == "above" and add(80).json()["direction"] == "below"
    assert add(80).status_code == 409 and add(100).status_code == 422 and add(5, "NOPE").status_code == 404
    assert add(-5).status_code == add(0).status_code == 422
    monkeypatch.setattr(accounts, "MAX_ALERTS", 2)
    assert add(130).status_code == 409


def test_alert_goes_off_once(monkeypatch):
    c, _ = sign_in(monkeypatch)
    for t in (120, 80):
        c.post("/api/alerts", json={"symbol": "AAA", "target": t})
    assert alerts.check({"AAA": 119.9}) == alerts.check({"AAA": None}) == alerts.check({}) == alerts.check({"AAA": 0}) == 0
    assert alerts.check({"AAA": 121.0}) == 1 and alerts.check({"AAA": 125.0}) == 0
    hit = next(a for a in c.get("/api/me").json()["alerts"] if a["triggered_at"])
    assert hit["triggered_price"] == 121.0 and hit["target"] == 120 and not hit["seen"]
    c.post("/api/alerts/seen")
    assert all(a["seen"] == bool(a["triggered_at"]) for a in c.get("/api/me").json()["alerts"])
    assert alerts.check({"AAA": 80.0}) == 1  # exactly the target counts


def test_cannot_touch_another_persons_alert(monkeypatch):
    a, _ = sign_in(monkeypatch)
    b, _ = sign_in(monkeypatch, "2")
    n = a.post("/api/alerts", json={"symbol": "AAA", "target": 80}).json()["id"]
    b.delete(f"/api/alerts/{n}")
    assert len(a.get("/api/me").json()["alerts"]) == 1 and b.get("/api/me").json()["alerts"] == []


class FakeSMTP:
    sent: list = []
    fail = False

    def __init__(self, *a, **k): pass
    def __enter__(self): return self
    def __exit__(self, *a): pass
    def starttls(self): pass
    def login(self, *a):
        if FakeSMTP.fail:
            raise OSError("down")
    def send_message(self, m): FakeSMTP.sent.append(m)


def test_alert_emails(monkeypatch):
    c, _ = sign_in(monkeypatch)
    off, _ = sign_in(monkeypatch, "2")
    off.patch("/api/me", json={"email_alerts": False})
    for x in (c, off):
        x.post("/api/alerts", json={"symbol": "AAA", "target": 80})
    alerts.check({"AAA": 79.0})
    monkeypatch.setattr(alerts.smtplib, "SMTP", FakeSMTP)
    alerts.send_emails()
    assert FakeSMTP.sent == []  # email isn't set up
    monkeypatch.setattr(settings, "smtp_user", "me@x.com")
    monkeypatch.setattr(settings, "smtp_password", "p")
    FakeSMTP.fail = True
    with pytest.raises(OSError):
        alerts.send_emails()
    FakeSMTP.fail = False
    alerts.send_emails()
    alerts.send_emails()
    assert [(m["To"], m["Subject"]) for m in FakeSMTP.sent] == [("u1@x.com", "AAA has fallen to Rs 79.00")]


def test_delete_account(monkeypatch):
    c, _ = sign_in(monkeypatch)
    c.put("/api/watchlist/AAA")
    c.post("/api/alerts", json={"symbol": "AAA", "target": 80})
    assert c.delete("/api/me").status_code == 204
    for t in ("users", "sessions", "watchlist", "alerts"):
        assert not db.execute(f"SELECT 1 FROM {t}")

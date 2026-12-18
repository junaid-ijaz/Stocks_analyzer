from fastapi.testclient import TestClient

from app import alerts, auth, db, mailer
from app.main import app

ON = {"status": "sale", "max_off": 40, "on_sale_items": 120, "typical_off": 30, "deals": [
    {"title": "Lawn Suit | AB-12-34", "price": 3000.0, "was": 5000.0, "off": 0.4, "url": "https://x.pk/products/a"}]}
CLAIMS = {"sub": "g-123", "email": "sara@example.com", "email_verified": True, "name": "Sara Khan", "picture": None}


def signed_in_client(monkeypatch):
    monkeypatch.setattr(auth, "verify_google", lambda credential: CLAIMS)
    c = TestClient(app)
    token = c.post("/api/auth/google", json={"credential": "x"}).json()["token"]
    c.headers["Authorization"] = f"Bearer {token}"
    return c


def outbox():
    return [dict(r) for r in db.execute("SELECT * FROM outbox")]


def test_sign_in_session_and_sign_out(monkeypatch):
    c = signed_in_client(monkeypatch)
    me = c.get("/api/me").json()
    assert me["user"]["email"] == "sara@example.com" and me["alerts"] == []
    assert db.execute("SELECT token_hash FROM sessions")[0]["token_hash"] != c.headers["Authorization"][7:]  # only a hash is kept
    c.post("/api/auth/logout")
    assert c.get("/api/me").status_code == 401


def test_bad_token_is_refused(monkeypatch):
    def bad(credential):
        raise auth.SignInError("wrong audience")
    monkeypatch.setattr(auth, "verify_google", bad)
    assert TestClient(app).post("/api/auth/google", json={"credential": "x"}).status_code == 401
    assert TestClient(app).get("/api/me", headers={"Authorization": "Bearer nope"}).status_code == 401


def test_alert_emails_once_per_sale_and_respects_threshold(monkeypatch):
    c = signed_in_client(monkeypatch)
    assert c.put("/api/alerts/engine", json={"min_off": 0}).status_code == 200
    assert c.put("/api/alerts/limelight", json={"min_off": 50}).status_code == 200
    assert c.put("/api/alerts/engine", json={"min_off": 33}).status_code == 422  # only the offered choices
    assert c.put("/api/alerts/nope", json={"min_off": 0}).status_code == 404

    for slug in ("engine", "limelight"):
        db.record_sale(slug, True, 40, "2026-12-18T00:00:00+00:00")
        alerts.notify(slug, ON)
    mails = outbox()
    assert [m["subject"] for m in mails] == ["Engine is on sale: up to 40% off"]  # limelight: 40% is under their 50%
    assert "Lawn Suit:" in mails[0]["text"] and "AB-12-34" not in mails[0]["text"] and mails[0]["stop_url"]

    alerts.notify("engine", ON)  # read again, same sale: no second email
    assert len(outbox()) == 1
    alerts.notify("limelight", {**ON, "max_off": 55})  # limelight's sale deepens past 50%: now it goes
    assert len(outbox()) == 2


def test_following_a_brand_already_on_sale_waits_for_the_next_sale(monkeypatch):
    db.record_sale("engine", True, 40, "2026-12-18T00:00:00+00:00")
    c = signed_in_client(monkeypatch)
    c.put("/api/alerts/engine", json={"min_off": 0})
    alerts.notify("engine", ON)
    assert outbox() == []
    db.record_sale("engine", False, 0, "2026-12-19T00:00:00+00:00")
    db.record_sale("engine", True, 40, "2026-12-25T00:00:00+00:00")
    alerts.notify("engine", ON)
    assert len(outbox()) == 1


def test_stop_link_and_delete_account(monkeypatch):
    c = signed_in_client(monkeypatch)
    c.put("/api/alerts/engine", json={"min_off": 0})
    token = db.execute("SELECT token FROM alerts")[0]["token"]
    assert TestClient(app).post("/api/alerts/stop", json={"token": token}).json() == {"brand": "Engine"}
    assert TestClient(app).post("/api/alerts/stop", json={"token": token}).status_code == 404
    c.put("/api/alerts/engine", json={"min_off": 0})
    db.execute("INSERT INTO outbox (to_addr, subject, text, html, created_at) VALUES ('sara@example.com', 's', 't', 'h', '2026-12-18')")
    assert c.delete("/api/me").status_code == 200
    assert outbox() == []
    assert db.execute("SELECT COUNT(*) n FROM alerts")[0]["n"] == 0 and db.execute("SELECT COUNT(*) n FROM sessions")[0]["n"] == 0


def test_outbox_without_smtp_logs_and_marks_sent(monkeypatch):
    c = signed_in_client(monkeypatch)
    c.put("/api/alerts/engine", json={"min_off": 0})
    db.record_sale("engine", True, 40, "2026-12-18T00:00:00+00:00")
    alerts.notify("engine", ON)
    assert mailer.deliver_pending() == 1
    assert outbox()[0]["sent_at"] and mailer.deliver_pending() == 0


def test_partial_read_can_start_a_sale_but_not_end_it(monkeypatch):
    import asyncio
    import httpx
    from app import collector, shopify
    from app.brands import BY_SLUG
    brand = BY_SLUG["engine"]
    reduced = [{"id": i, "title": "x", "url": "", "image": None, "section": "women", "price": 600.0, "was": 1000.0, "off": 0.4, "available": True} for i in range(30)]
    full = [{**i, "was": None, "off": 0.0} for i in reduced]

    async def fake(client, b, items=None):
        return state["items"], state["complete"]
    state = {"items": reduced, "complete": False}
    monkeypatch.setattr(shopify, "products", fake)
    asyncio.run(collector.check(httpx.AsyncClient(), brand))
    assert db.open_period("engine")  # started, from part of the shop
    state.update(items=full, complete=False)
    asyncio.run(collector.check(httpx.AsyncClient(), brand))
    assert db.open_period("engine")  # part of the shop at full price doesn't end it
    state.update(complete=True)
    asyncio.run(collector.check(httpx.AsyncClient(), brand))
    assert db.open_period("engine") is None  # the whole shop at full price does


def test_old_emails_are_forgotten():
    db.execute("INSERT INTO outbox (to_addr, subject, text, html, created_at, sent_at) VALUES ('a@b.c', 's', 't', 'h', '2020-01-01T00:00:00+00:00', '2020-01-01T00:00:00+00:00')")
    mailer.deliver_pending()
    assert outbox() == []


def test_firebase_token_checks(monkeypatch):
    """Real signature checks, with our own key standing in for Firebase's."""
    import time
    import jwt
    from cryptography.hazmat.primitives.asymmetric import rsa
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    monkeypatch.setattr(auth._keys, "get_signing_key_from_jwt", lambda t: type("K", (), {"key": key.public_key()})())
    project = auth.settings.firebase_project_id
    now = int(time.time())
    good = {"iss": f"https://securetoken.google.com/{project}", "aud": project, "sub": "fb-uid", "iat": now, "exp": now + 3600, "auth_time": now,
            "email": "sara@example.com", "email_verified": True, "name": "Sara", "firebase": {"sign_in_provider": "google.com", "identities": {"google.com": ["g-1"]}}}
    sign = lambda **c: jwt.encode({**good, **c}, key, algorithm="RS256")
    assert auth.verify_google(sign())["sub"] == "g-1"
    for bad in [dict(aud="other-project"), dict(iss="https://evil.example"), dict(email_verified=False), dict(auth_time=now - 3600),
                dict(exp=now - 100), dict(firebase={"sign_in_provider": "password", "identities": {}})]:
        try:
            auth.verify_google(sign(**bad))
            raise AssertionError(f"accepted {bad}")
        except auth.SignInError:
            pass

from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager
from typing import Any, Literal

from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from . import admin, alerts, auth, collector, db, mailer, price_alerts, products, push, stores, suggestions, visits
from .shopify import clean_title
from .brands import BRANDS, BY_SLUG, ELSEWHERE, Brand
from .config import settings

logging.basicConfig(level=logging.INFO)

Section = Literal["women", "men", "kids"]
STATUS_ORDER = {"sale": 0, "few": 1, "none": 2, None: 3}


@asynccontextmanager
async def lifespan(app: FastAPI):
    db.conn()
    tasks = [asyncio.create_task(collector.keep_fresh()), asyncio.create_task(mailer.keep_sending()), asyncio.create_task(tidy_visits())]
    yield
    for t in tasks:
        t.cancel()


async def tidy_visits() -> None:
    while True:
        try:
            visits.tidy()
        except Exception:
            logging.exception("tidying visits failed")
        await asyncio.sleep(86400)


app = FastAPI(title="Fairlight Value API", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:3000"], allow_methods=["GET"], allow_headers=["*"])


def brand_view(brand: Brand, saved: dict[str, Any] | None, since: dict[str, Any] | None, deals: bool = False) -> dict[str, Any]:
    """A brand and its latest sale. Without `deals`, its products are left out: the list stays small."""
    summary = dict((saved or {}).get("summary") or {})
    found_deals = [{**d, "title": clean_title(d["title"])} for d in summary.pop("deals", [])]  # also tidies ones saved before
    return {
        "slug": brand.slug,
        "name": brand.name,
        "url": brand.url,
        "sections": list(brand.sections),
        "kind": brand.kind,
        "shops": stores.has_shops(brand.slug),  # True: shops and online; False: online only; None: not known
        "cities": stores.cities(brand.slug),
        "store_page": stores.store_page(brand.slug),  # where it has its own shops; None: we couldn't tell
        "checked_at": (saved or {}).get("checked_at"),
        "failing": bool((saved or {}).get("error")),
        "sale": summary or None,  # None: not read yet
        "since": since,
        **({"deals": found_deals} if deals else {}),
    }


def ordered(views: list[dict[str, Any]]) -> list[dict[str, Any]]:
    def key(v: dict[str, Any]):
        s = v["sale"] or {}
        return (STATUS_ORDER[s.get("status")], -s.get("max_off", 0), -s.get("on_sale_items", 0), v["name"])
    return sorted(views, key=key)


@app.get("/api/health")
async def health():
    return {"ok": True}


@app.get("/api/sales")
async def sales(response: Response):
    """Every brand we follow, those on sale first, biggest discount first, and the ones we can only link to."""
    saved, since = db.statuses(), db.current_sales()
    views = ordered([brand_view(b, saved.get(b.slug), since.get(b.slug)) for b in BRANDS])
    checked = [v["checked_at"] for v in views if v["checked_at"]]
    response.headers["Cache-Control"] = "public, max-age=300"
    elsewhere = [{"slug": e.slug, "name": e.name, "url": e.url} for e in ELSEWHERE]
    # The cities the city filter offers: those where at least two brands have a shop, biggest first.
    cities = [c for c in stores.CITIES if sum(c in (v["cities"] or ()) for v in views) >= 2]
    return {"brands": views, "elsewhere": elsewhere, "cities": cities, "stores_checked": stores.checked(),
            "checked_at": max(checked) if checked else None}


@app.get("/api/deals")
async def deals(
    response: Response,
    section: Section | None = None,
    per_brand: int = Query(4, ge=1, le=60),
    limit: int = Query(24, ge=1, le=1000),
):
    """The biggest discounts across every brand, a few from each so one brand can't fill the page."""
    found: list[dict[str, Any]] = []
    for slug, saved in db.statuses().items():
        brand = BY_SLUG.get(slug)
        if brand is None or not saved["summary"]:
            continue
        mine = [d for d in saved["summary"]["deals"] if section is None or d["section"] == section]
        found += [{**d, "title": clean_title(d["title"]), "brand_name": brand.name} for d in mine[:per_brand]]
    found.sort(key=lambda d: (-d["off"], d["price"]))
    response.headers["Cache-Control"] = "public, max-age=300"
    return {"deals": found[:limit]}


@app.get("/api/brands/{slug}")
async def brand(slug: str, response: Response):
    """One brand: its sale now, its best deals and the sales we've seen it hold."""
    b = BY_SLUG.get(slug)
    if b is None:
        raise HTTPException(404, "We don't follow that brand")
    view = brand_view(b, db.statuses().get(slug), db.current_sales().get(slug), deals=True)
    response.headers["Cache-Control"] = "public, max-age=300"
    return {**view, "history": db.sale_periods(slug)}


@app.get("/api/products")
async def product_list(response: Response, offset: int = Query(0, ge=0), limit: int = Query(1000, ge=1, le=50000)):
    """Product pages for the sitemap: those still in a shop and in stock."""
    response.headers["Cache-Control"] = "public, max-age=3600"
    return {"total": products.count(), "products": products.listed(offset, limit)}


@app.get("/api/products/caught")
async def caught(response: Response, limit: int = Query(12, ge=1, le=100)):
    """Discounts measured from a "was" price well above what the piece sold for before the sale."""
    response.headers["Cache-Control"] = "public, max-age=300"
    return {"products": products.caught(limit)}


@app.get("/api/products/{slug}/{handle}")
async def product(slug: str, handle: str, response: Response):
    """One product: its price now, every price we've seen, and whether its discount is real."""
    found = products.page(slug, handle)
    if found is None:
        raise HTTPException(404, "We haven't seen that product")
    response.headers["Cache-Control"] = "public, max-age=300"
    return found


# Signing in and alerts. Only the website's server calls these: it keeps the session token in an
# HttpOnly cookie and passes it on as "Authorization: Bearer <token>".


def _token(authorization: str | None) -> str | None:
    return authorization.removeprefix("Bearer ").strip() if authorization and authorization.startswith("Bearer ") else None


def signed_in(authorization: str | None = Header(None)) -> dict[str, Any]:
    user = auth.user_for(_token(authorization))
    if user is None:
        raise HTTPException(401, "Please sign in")
    return user


class GoogleSignIn(BaseModel):
    credential: str


@app.post("/api/auth/google")
async def google_sign_in(body: GoogleSignIn):
    try:
        claims = await asyncio.to_thread(auth.verify_google, body.credential)  # may fetch Google's keys
    except auth.SignInError as exc:
        raise HTTPException(401, f"Couldn't sign you in: {exc}") from exc
    token, user = auth.sign_in(claims)
    return {"token": token, "user": user, "max_age": auth.settings.session_days * 86400}


@app.post("/api/auth/logout")
async def logout(authorization: str | None = Header(None)):
    if token := _token(authorization):
        auth.sign_out(token)
    return {"ok": True}


@app.get("/api/me")
async def me(user: dict[str, Any] = Depends(signed_in)):
    return {"user": user, "alerts": alerts.user_alerts(user["id"]), "price_alerts": price_alerts.user_alerts(user["id"]),
            "push_devices": push.devices(user["id"])}


class AlertIn(BaseModel):
    min_off: int = 0


@app.put("/api/alerts/{slug}")
async def put_alert(slug: str, body: AlertIn, user: dict[str, Any] = Depends(signed_in)):
    if slug not in BY_SLUG:
        raise HTTPException(404, "We don't follow that brand")
    if body.min_off not in alerts.MIN_OFF_CHOICES:
        raise HTTPException(422, f"min_off must be one of {alerts.MIN_OFF_CHOICES}")
    alerts.set_alert(user["id"], slug, body.min_off)
    return {"alerts": alerts.user_alerts(user["id"])}


@app.delete("/api/alerts/{slug}")
async def delete_alert(slug: str, user: dict[str, Any] = Depends(signed_in)):
    alerts.remove_alert(user["id"], slug)
    return {"alerts": alerts.user_alerts(user["id"])}


class SuggestionIn(BaseModel):
    name: str = ""
    url: str = ""
    website: str = ""  # a field people never see: only bots fill it in


@app.post("/api/suggestions")
async def suggest_brand(body: SuggestionIn):
    """Someone couldn't find a brand: note its name and site for us to check by hand."""
    if body.website:
        return {"status": "added"}  # a bot: say thanks, keep nothing
    try:
        return suggestions.suggest(body.name, body.url)
    except suggestions.Unclear as exc:
        raise HTTPException(422, str(exc))
    except suggestions.TooMany:
        raise HTTPException(429, "We've had a lot of suggestions this hour. Please try again later.")


class StopIn(BaseModel):
    token: str


@app.post("/api/alerts/stop")
async def stop_alert(body: StopIn):
    """The "stop this alert" link in an email. Works without signing in: the token is the key."""
    name = alerts.stop_by_token(body.token)
    if name is None:
        raise HTTPException(404, "That alert has already been stopped")
    return {"brand": name}


@app.delete("/api/me")
async def delete_me(user: dict[str, Any] = Depends(signed_in)):
    """Delete the account: the person, their sessions, their alerts and any emails to them we still hold."""
    db.execute("DELETE FROM outbox WHERE to_addr = ?", (user["email"],))
    db.execute("DELETE FROM users WHERE id = ?", (user["id"],))
    return {"ok": True}


class VisitIn(BaseModel):
    visitor: str
    session: str
    path: str
    title: str | None = None
    referrer: str | None = None
    standalone: bool = False  # opened from the installed app


class EventIn(BaseModel):
    visitor: str
    kind: str


@app.post("/api/track/event", status_code=204)
async def track_event(body: EventIn, request: Request):
    """An install or a notification choice, sent under the same cookie choice as page views."""
    try:
        visits.event(body.visitor, body.kind, request.headers.get("user-agent", ""))
    except visits.Ignored:
        pass
    return Response(status_code=204)


@app.post("/api/track", status_code=204)
async def track(body: VisitIn, request: Request):
    """One page someone opened, sent by the browser when their cookie choice allows analytics."""
    own = (request.headers.get("x-forwarded-host") or request.headers.get("host") or "").split(":")[0].removeprefix("www.")
    try:
        visits.record(body.visitor, body.session, body.path, body.title, body.referrer, request.headers.get("user-agent", ""), own or None, body.standalone)
    except visits.Ignored:
        pass
    return Response(status_code=204)


# The admin page has its own login (SALES_ADMIN_USERNAME and SALES_ADMIN_PASSWORD_HASH), apart from the
# site's Google sign-in. The website's server keeps the admin session token in its own HttpOnly cookie and
# passes it on as "Authorization: Bearer <token>".


def admin_only(authorization: str | None = Header(None)) -> None:
    if not admin.session_ok(_token(authorization)):
        raise HTTPException(401, "Please sign in to the admin page")


class AdminLogIn(BaseModel):
    username: str
    password: str


@app.post("/api/admin/login")
async def admin_log_in(body: AdminLogIn):
    if not admin.configured():
        raise HTTPException(503, "The admin login isn't set up: run scripts/admin_password.py")
    try:
        found = await asyncio.to_thread(admin.log_in, body.username[:200], body.password[:200])  # scrypt is slow on purpose
    except admin.LockedOut:
        raise HTTPException(429, "Too many wrong passwords. Please wait 15 minutes and try again.")
    if found is None:
        raise HTTPException(401, "Wrong username or password")
    token, seconds = found
    return {"token": token, "max_age": seconds}


@app.post("/api/admin/logout")
async def admin_log_out(authorization: str | None = Header(None)):
    if token := _token(authorization):
        admin.log_out(token)
    return {"ok": True}


@app.get("/api/admin/overview")
async def admin_overview(days: int = Query(30, ge=1, le=visits.KEEP_DAYS), _: None = Depends(admin_only)):
    return {**visits.overview(days), "weekly": visits.weekly(8), "counts": admin.counts(), "suggestions": len(suggestions.pending())}


@app.get("/api/admin/journeys")
async def admin_journeys(days: int = Query(7, ge=1, le=visits.KEEP_DAYS), limit: int = Query(50, ge=1, le=500),
                         visitor: str | None = None, _: None = Depends(admin_only)):
    return {"journeys": visits.journeys(days, limit, visitor)}


@app.get("/api/admin/suggestions")
async def admin_suggestions(_: None = Depends(admin_only)):
    return {"suggestions": suggestions.pending()}


class KeyIn(BaseModel):
    key: str


@app.post("/api/admin/suggestions/check")
async def admin_check_suggestion(body: KeyIn, _: None = Depends(admin_only)):
    return await admin.check_shop(body.key)


@app.post("/api/admin/suggestions/done")
async def admin_suggestion_done(body: KeyIn, _: None = Depends(admin_only)):
    """Take a suggestion off the list, once it's been added or turned down."""
    if not suggestions.done(body.key):
        raise HTTPException(404, "That suggestion isn't on the list any more")
    return {"suggestions": suggestions.pending()}


# Price alerts on one product: "tell me when this drops below Rs 3,000".


class PriceAlertIn(BaseModel):
    target: float


@app.put("/api/products/{slug}/{handle}/alert")
async def put_price_alert(slug: str, handle: str, body: PriceAlertIn, user: dict[str, Any] = Depends(signed_in)):
    try:
        price_alerts.set_alert(user["id"], slug, handle, body.target)
    except LookupError as exc:
        raise HTTPException(404, str(exc))
    except price_alerts.Unclear as exc:
        raise HTTPException(422, str(exc))
    return {"price_alerts": price_alerts.user_alerts(user["id"])}


@app.delete("/api/products/{slug}/{handle}/alert")
async def delete_price_alert(slug: str, handle: str, user: dict[str, Any] = Depends(signed_in)):
    price_alerts.remove_alert(user["id"], slug, handle)
    return {"price_alerts": price_alerts.user_alerts(user["id"])}


# Push notifications. The public key is for the browser to subscribe with; it isn't secret.


@app.get("/api/push/key")
async def push_key(response: Response):
    response.headers["Cache-Control"] = "public, max-age=3600"
    return {"key": settings.vapid_public_key if push.enabled() else None}


class PushKeys(BaseModel):
    p256dh: str
    auth: str


class PushSubIn(BaseModel):
    endpoint: str
    keys: PushKeys


@app.post("/api/push/subscribe")
async def push_subscribe(body: PushSubIn, user: dict[str, Any] = Depends(signed_in)):
    if not push.enabled():
        raise HTTPException(503, "Notifications aren't set up on this server")
    try:
        push.subscribe(user["id"], body.endpoint, body.keys.p256dh, body.keys.auth)
    except push.BadSubscription as exc:
        raise HTTPException(422, str(exc))
    return {"push_devices": push.devices(user["id"])}


class EndpointIn(BaseModel):
    endpoint: str


@app.post("/api/push/unsubscribe")
async def push_unsubscribe(body: EndpointIn, user: dict[str, Any] = Depends(signed_in)):
    push.unsubscribe(body.endpoint, user["id"])
    return {"push_devices": push.devices(user["id"])}


@app.post("/api/push/test")
async def push_test(user: dict[str, Any] = Depends(signed_in)):
    """A notification to the person's own devices, to see that it works."""
    n = push.queue(user["id"], "Notifications are on", "We'll tell you here when a brand you follow has a sale, or a piece you watch drops.",
                   f"{settings.site_url}/account", tag="test")
    await asyncio.to_thread(push.deliver_pending)
    return {"queued": n}

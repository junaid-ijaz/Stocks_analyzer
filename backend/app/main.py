from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager
from typing import Any, Literal

from fastapi import Depends, FastAPI, Header, HTTPException, Query, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from . import alerts, auth, collector, db, mailer, products, stores, suggestions
from .shopify import clean_title
from .brands import BRANDS, BY_SLUG, ELSEWHERE, Brand

logging.basicConfig(level=logging.INFO)

Section = Literal["women", "men", "kids"]
STATUS_ORDER = {"sale": 0, "few": 1, "none": 2, None: 3}


@asynccontextmanager
async def lifespan(app: FastAPI):
    db.conn()
    tasks = [asyncio.create_task(collector.keep_fresh()), asyncio.create_task(mailer.keep_sending())]
    yield
    for t in tasks:
        t.cancel()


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
    return {"user": user, "alerts": alerts.user_alerts(user["id"])}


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

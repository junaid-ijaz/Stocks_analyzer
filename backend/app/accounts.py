"""Google sign-in (through Firebase), watchlists and price alerts.

The browser signs in with Firebase and sends us the ID token it gets. We check
that token once, then use our own session: a random token in an HttpOnly cookie,
of which the database holds only a hash.
"""

from __future__ import annotations

import hashlib
import logging
import secrets
import time
from datetime import datetime, timedelta, timezone
from typing import Annotated, Any

import jwt
from fastapi import APIRouter, Cookie, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field

from . import db, psx, service
from .config import settings
from .licence import NeedsMarketData

log = logging.getLogger(__name__)

_keys = jwt.PyJWKClient("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com", timeout=10)
MAX_LOGIN_AGE = 300  # seconds
SESSION_DAYS = 30
MAX_WATCHED, MAX_ALERTS, MAX_HOLDINGS = 100, 50, 100


def check_origin(request: Request) -> None:
    """Other websites can't make changes using a visitor's cookie."""
    origin = request.headers.get("origin")
    if request.method not in ("GET", "HEAD") and origin and origin != settings.site_url:
        raise HTTPException(403, "This request came from another site")


router = APIRouter(prefix="/api", dependencies=[Depends(check_origin)])


# ---- sessions ---------------------------------------------------------------

def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def create_session(user_id: int) -> str:
    token = secrets.token_urlsafe(32)
    db.execute("DELETE FROM sessions WHERE expires_at < ?", (db.now_iso(),))
    expires = (datetime.now(timezone.utc) + timedelta(days=SESSION_DAYS)).isoformat(timespec="seconds")
    db.execute("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)", (_hash(token), user_id, expires))
    return token


def maybe_user(session: Annotated[str | None, Cookie()] = None) -> dict[str, Any] | None:
    if not session:
        return None
    rows = db.execute(
        "SELECT u.* FROM users u JOIN sessions s ON s.user_id = u.id WHERE s.token_hash = ? AND s.expires_at > ?",
        (_hash(session), db.now_iso()),
    )
    return dict(rows[0]) if rows else None


def need_user(user: Annotated[dict[str, Any] | None, Depends(maybe_user)]) -> dict[str, Any]:
    if user is None:
        raise HTTPException(401, "Please sign in")
    return user


MaybeUser = Annotated[dict[str, Any] | None, Depends(maybe_user)]
User = Annotated[dict[str, Any], Depends(need_user)]


# ---- Google sign-in ---------------------------------------------------------

def signing_key(token: str) -> Any:
    """Google's public key for this token. PyJWKClient keeps the keys for a few minutes."""
    return _keys.get_signing_key_from_jwt(token).key


def check_token(token: str) -> dict[str, Any]:
    """Who signed in, or ValueError. https://firebase.google.com/docs/auth/admin/verify-id-tokens"""
    project = settings.firebase_project_id
    try:
        claims = jwt.decode(
            token, signing_key(token), algorithms=["RS256"], audience=project, issuer=f"https://securetoken.google.com/{project}",
            leeway=30, options={"require": ["exp", "iat", "aud", "iss", "sub", "auth_time"]},
        )
    except jwt.PyJWKClientConnectionError:
        raise
    except jwt.PyJWTError as exc:
        raise ValueError(str(exc)) from exc
    firebase = claims.get("firebase") or {}
    google_ids = (firebase.get("identities") or {}).get("google.com") or []
    if firebase.get("sign_in_provider") != "google.com" or not google_ids:
        raise ValueError("not a Google sign-in")
    if not claims.get("email") or claims.get("email_verified") is not True:
        raise ValueError("no verified email")
    if time.time() - claims["auth_time"] > MAX_LOGIN_AGE:  # a leaked old token can't start a new session
        raise ValueError("signed in too long ago")
    return {"google_id": str(google_ids[0]), "email": claims["email"], "name": claims.get("name") or claims["email"].split("@")[0]}


class Login(BaseModel):
    token: str = Field(max_length=8000)


@router.post("/auth/login", status_code=204)
def login(body: Login, response: Response):
    try:
        who = check_token(body.token)
    except ValueError as exc:
        log.warning("sign-in refused: %s", exc)
        raise HTTPException(401, "Google sign-in couldn't be confirmed. Please try again.")
    except jwt.PyJWKClientConnectionError as exc:
        log.warning("can't get Google's keys: %s", exc)
        raise HTTPException(502, "We can't reach Google right now. Please try again.")
    row = db.execute(
        "INSERT INTO users (google_sub, email, name, created_at) VALUES (?, ?, ?, ?) "
        "ON CONFLICT (google_sub) DO UPDATE SET email = excluded.email, name = excluded.name RETURNING id",
        (who["google_id"], who["email"], who["name"], db.now_iso()),
    )[0]
    response.set_cookie("session", create_session(row["id"]), max_age=SESSION_DAYS * 86400, httponly=True, samesite="lax", secure=settings.site_url.startswith("https://"))


@router.post("/auth/logout", status_code=204)
async def logout(response: Response, session: Annotated[str | None, Cookie()] = None):
    if session:
        db.execute("DELETE FROM sessions WHERE token_hash = ?", (_hash(session),))
    response.delete_cookie("session")


# ---- the signed-in user -----------------------------------------------------

@router.get("/me")
async def me(user: MaybeUser, response: Response):
    response.headers["Cache-Control"] = "no-store"
    out: dict[str, Any] = {"email_available": settings.email_ready, "user": None, "watchlist": [], "alerts": [], "holdings": {}}
    if user:
        out["user"] = {"name": user["name"], "email": user["email"], "email_alerts": bool(user["email_alerts"])}
        out["watchlist"] = watched(user["id"])
        out["holdings"] = {h["symbol"]: {"shares": h["shares"], "cost": h["cost"]} for h in owned(user["id"])}
        out["alerts"] = [_alert(r) for r in db.execute("SELECT * FROM alerts WHERE user_id = ? ORDER BY COALESCE(triggered_at, created_at) DESC, id DESC LIMIT 200", (user["id"],))]
    return out


class Preferences(BaseModel):
    email_alerts: bool


@router.patch("/me", status_code=204)
async def preferences(user: User, body: Preferences):
    db.execute("UPDATE users SET email_alerts = ? WHERE id = ?", (int(body.email_alerts), user["id"]))


@router.delete("/me", status_code=204)
async def delete_account(user: User, response: Response):
    for table in ("sessions", "watchlist", "alerts", "holdings"):
        db.execute(f"DELETE FROM {table} WHERE user_id = ?", (user["id"],))
    db.execute("DELETE FROM users WHERE id = ?", (user["id"],))
    response.delete_cookie("session")


# ---- watchlist --------------------------------------------------------------

def watched(user_id: int) -> list[str]:
    return [r["symbol"] for r in db.execute("SELECT symbol FROM watchlist WHERE user_id = ? ORDER BY added_at DESC, symbol", (user_id,))]


async def known_symbol(symbol: str) -> str:
    s = symbol.upper().strip()
    if not db.execute("SELECT 1 FROM snapshots WHERE symbol = ?", (s,)) and s not in await live_prices():
        raise HTTPException(404, "No such company")
    return s


async def live_prices() -> dict[str, float]:
    try:
        return {r.symbol: r.price for r in await psx.get_index(service.GROUPS["all"]) if r.price}
    except psx.PSXError as exc:
        raise HTTPException(502, f"Can't get prices from PSX right now: {exc}")


@router.put("/watchlist/{symbol}", status_code=204, dependencies=[NeedsMarketData])
async def watch(symbol: str, user: User):
    symbol = await known_symbol(symbol)
    if db.execute("SELECT COUNT(*) AS n FROM watchlist WHERE user_id = ?", (user["id"],))[0]["n"] >= MAX_WATCHED:
        raise HTTPException(409, f"A watchlist can hold {MAX_WATCHED} companies")
    db.execute("INSERT OR IGNORE INTO watchlist (user_id, symbol, added_at) VALUES (?, ?, ?)", (user["id"], symbol, db.now_iso()))


@router.delete("/watchlist/{symbol}", status_code=204)
async def unwatch(symbol: str, user: User):
    db.execute("DELETE FROM watchlist WHERE user_id = ? AND symbol = ?", (user["id"], symbol.upper()))


# ---- portfolio --------------------------------------------------------------

class Holding(BaseModel):
    shares: int = Field(gt=0, le=1_000_000_000)
    cost: float | None = Field(default=None, gt=0, lt=1e7, allow_inf_nan=False)


def owned(user_id: int) -> list[dict[str, Any]]:
    return [dict(r) for r in db.execute("SELECT symbol, shares, cost FROM holdings WHERE user_id = ? ORDER BY symbol", (user_id,))]


@router.put("/portfolio/{symbol}", status_code=204, dependencies=[NeedsMarketData])
async def own(symbol: str, user: User, body: Holding):
    symbol = await known_symbol(symbol)
    mine = {h["symbol"] for h in owned(user["id"])}
    if symbol not in mine and len(mine) >= MAX_HOLDINGS:
        raise HTTPException(409, f"A portfolio can hold {MAX_HOLDINGS} companies")
    db.execute(
        "INSERT INTO holdings (user_id, symbol, shares, cost, added_at) VALUES (?, ?, ?, ?, ?) "
        "ON CONFLICT (user_id, symbol) DO UPDATE SET shares = excluded.shares, cost = excluded.cost",
        (user["id"], symbol, body.shares, body.cost, db.now_iso()),
    )


@router.delete("/portfolio/{symbol}", status_code=204)
async def disown(symbol: str, user: User):
    db.execute("DELETE FROM holdings WHERE user_id = ? AND symbol = ?", (user["id"], symbol.upper()))


# ---- alerts -----------------------------------------------------------------

class NewAlert(BaseModel):
    symbol: str = Field(max_length=12)
    target: float = Field(gt=0, lt=1e7, allow_inf_nan=False)


def _alert(r: Any) -> dict[str, Any]:
    return {k: r[k] for k in ("id", "symbol", "direction", "target", "created_at", "triggered_at", "triggered_price")} | {"seen": bool(r["seen"])}


@router.post("/alerts", status_code=201, dependencies=[NeedsMarketData])
async def add_alert(user: User, body: NewAlert):
    """The direction follows from today's price: a target above it means "rises to", below it "falls to"."""
    symbol, target = body.symbol.upper().strip(), round(body.target, 2)
    price = (await live_prices()).get(symbol)
    if price is None:
        raise HTTPException(404, "We have no live price for this company, so we can't watch it")
    if target <= 0 or target == round(price, 2):
        raise HTTPException(422, f"The price is already Rs {price:,.2f}. Choose a higher or lower one.")
    if db.execute("SELECT 1 FROM alerts WHERE user_id = ? AND symbol = ? AND target = ? AND triggered_at IS NULL", (user["id"], symbol, target)):
        raise HTTPException(409, "You already have this alert")
    if db.execute("SELECT COUNT(*) AS n FROM alerts WHERE user_id = ? AND triggered_at IS NULL", (user["id"],))[0]["n"] >= MAX_ALERTS:
        raise HTTPException(409, f"You can have {MAX_ALERTS} alerts waiting at once")
    return _alert(db.execute(
        "INSERT INTO alerts (user_id, symbol, direction, target, created_at) VALUES (?, ?, ?, ?, ?) RETURNING *",
        (user["id"], symbol, "above" if target > price else "below", target, db.now_iso()),
    )[0])


@router.post("/alerts/seen", status_code=204)
async def alerts_seen(user: User):
    db.execute("UPDATE alerts SET seen = 1 WHERE user_id = ? AND triggered_at IS NOT NULL", (user["id"],))


@router.delete("/alerts/{alert_id}", status_code=204)
async def delete_alert(alert_id: int, user: User):
    db.execute("DELETE FROM alerts WHERE id = ? AND user_id = ?", (alert_id, user["id"]))

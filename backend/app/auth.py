"""Sign in with Google (through Firebase): check the token the browser got, then keep the person signed in with a session."""

from __future__ import annotations

import hashlib
import secrets
import time
from datetime import datetime, timedelta, timezone
from typing import Any

import jwt

from . import db
from .config import settings

# Google sign-in runs through Firebase (the same project as the website's lib/firebase.ts). Firebase
# signs its tokens with these keys: https://firebase.google.com/docs/auth/admin/verify-id-tokens
FIREBASE_KEYS = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"
MAX_LOGIN_AGE = 300  # seconds: a leaked old token can't start a new session
_keys = jwt.PyJWKClient(FIREBASE_KEYS, cache_keys=True, lifespan=3600, timeout=10)


class SignInError(Exception):
    """The token isn't a valid, fresh Google sign-in for this site."""


def verify_google(credential: str) -> dict[str, Any]:
    """The person Google says this is: checks Firebase's signature, that the token was issued for our project,
    is fresh, came from a Google sign-in, and that Google has verified the email. Returns sub (Google's id
    for the person), email, name and picture."""
    project = settings.firebase_project_id
    if not project:
        raise SignInError("Google sign-in isn't set up on this server")
    try:
        key = _keys.get_signing_key_from_jwt(credential)
        claims = jwt.decode(
            credential, key.key, algorithms=["RS256"], audience=project, issuer=f"https://securetoken.google.com/{project}",
            leeway=30, options={"require": ["exp", "iat", "aud", "iss", "sub", "auth_time"]},
        )
    except jwt.PyJWTError as exc:
        raise SignInError(str(exc)) from exc
    firebase = claims.get("firebase") or {}
    google_ids = (firebase.get("identities") or {}).get("google.com") or []
    if firebase.get("sign_in_provider") != "google.com" or not google_ids:
        raise SignInError("not a Google sign-in")
    if not claims.get("email") or claims.get("email_verified") is not True:
        raise SignInError("Google hasn't verified this email address")
    if time.time() - claims["auth_time"] > MAX_LOGIN_AGE:
        raise SignInError("signed in too long ago: please try again")
    return {"sub": str(google_ids[0]), "email": claims["email"], "name": claims.get("name"), "picture": claims.get("picture")}


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def sign_in(claims: dict[str, Any]) -> tuple[str, dict[str, Any]]:
    """Find or add the person, and start a session. Returns the session token (for the cookie) and the user."""
    now = db.now_iso()
    db.execute(
        "INSERT INTO users (google_sub, email, name, picture, created_at) VALUES (?, ?, ?, ?, ?) "
        "ON CONFLICT(google_sub) DO UPDATE SET email = excluded.email, name = excluded.name, picture = excluded.picture",
        (claims["sub"], claims["email"], claims.get("name"), claims.get("picture"), now),
    )
    user = dict(db.execute("SELECT id, email, name, picture FROM users WHERE google_sub = ?", (claims["sub"],))[0])
    token = secrets.token_urlsafe(32)
    expires = datetime.now(timezone.utc) + timedelta(days=settings.session_days)
    db.execute("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)", (_hash(token), user["id"], expires.isoformat(timespec="seconds")))
    db.execute("DELETE FROM sessions WHERE expires_at < ?", (now,))  # tidy up old ones
    return token, user


def user_for(token: str | None) -> dict[str, Any] | None:
    if not token:
        return None
    rows = db.execute(
        "SELECT u.id, u.email, u.name, u.picture FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?",
        (_hash(token), db.now_iso()),
    )
    return dict(rows[0]) if rows else None


def sign_out(token: str) -> None:
    db.execute("DELETE FROM sessions WHERE token_hash = ?", (_hash(token),))

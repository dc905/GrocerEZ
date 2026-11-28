"""Sign-in: guest accounts, email + password, opaque bearer tokens.

* A new phone gets a **guest** account straight away (just a name), so trying
  the app takes one tap. Adding an email + password later lets the person sign
  in again on another phone; the account and its data stay the same.
* Tokens are random strings kept on the phone. The database only stores their
  SHA-256 hash, so a database leak doesn't hand out working tokens.
* Passwords are hashed with scrypt (Python standard library), salted per user.

The hashing helpers are pure; the FastAPI dependencies below them read the
`Authorization: Bearer <token>` header.
"""

from __future__ import annotations

import hashlib
import hmac
import os
import secrets

import psycopg
from fastapi import Depends, Header, HTTPException, Request

from .db import get_conn

# scrypt cost settings (n=2^14, r=8, p=1: ~16 MB of memory per hash).
SCRYPT_N, SCRYPT_R, SCRYPT_P = 2**14, 8, 1
MIN_PASSWORD_LENGTH = 8


def hash_password(password: str, salt: bytes | None = None) -> str:
    salt = salt or os.urandom(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=SCRYPT_N, r=SCRYPT_R, p=SCRYPT_P, dklen=32)
    return f"scrypt${SCRYPT_N}${SCRYPT_R}${SCRYPT_P}${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: str | None) -> bool:
    if not stored:
        return False
    try:
        algo, n, r, p, salt_hex, digest_hex = stored.split("$")
    except ValueError:
        return False
    if algo != "scrypt":
        return False
    digest = hashlib.scrypt(
        password.encode(), salt=bytes.fromhex(salt_hex), n=int(n), r=int(r), p=int(p), dklen=len(digest_hex) // 2
    )
    return hmac.compare_digest(digest.hex(), digest_hex)


def new_token() -> str:
    return secrets.token_urlsafe(32)


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def normalize_email(email: str) -> str:
    return email.strip().lower()


def create_session(conn: psycopg.Connection, user_id: int) -> str:
    token = new_token()
    conn.execute("INSERT INTO sessions (token_hash, user_id) VALUES (%s, %s)", (token_hash(token), user_id))
    return token


def _bearer(authorization: str | None) -> str | None:
    if not authorization:
        return None
    scheme, _, token = authorization.partition(" ")
    return token.strip() if scheme.lower() == "bearer" and token.strip() else None


def user_for_token(conn: psycopg.Connection, token: str | None) -> dict | None:
    if not token:
        return None
    row = conn.execute(
        """UPDATE sessions SET last_used_at = now() WHERE token_hash = %s
           RETURNING user_id""",
        (token_hash(token),),
    ).fetchone()
    if not row:
        return None
    conn.commit()
    return conn.execute("SELECT * FROM users WHERE id=%s", (row["user_id"],)).fetchone()


def current_user(
    authorization: str | None = Header(default=None), conn: psycopg.Connection = Depends(get_conn)
) -> dict:
    user = user_for_token(conn, _bearer(authorization))
    if user is None:
        raise HTTPException(401, "Not signed in", headers={"WWW-Authenticate": "Bearer"})
    return user


def optional_user(
    authorization: str | None = Header(default=None), conn: psycopg.Connection = Depends(get_conn)
) -> dict | None:
    return user_for_token(conn, _bearer(authorization))


def require_owner(request: Request, user: dict = Depends(current_user)) -> dict:
    """Router-level guard: /users/{user_id}/... only works with that user's own token."""
    raw = request.path_params.get("user_id")
    if raw is not None and str(user["id"]) != str(raw):
        raise HTTPException(403, "This isn't your account")
    return user


def require_admin(user: dict = Depends(current_user)) -> dict:
    if not user["is_admin"]:
        raise HTTPException(403, "Admins only")
    return user


def demo_login_enabled() -> bool:
    """`POST /auth/demo` signs in as the seeded demo user. Never on in production."""
    return os.environ.get("DEMO_LOGIN", "0") == "1"

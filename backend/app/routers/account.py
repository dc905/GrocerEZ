"""Sign up, sign in, sign out, delete the account."""

from __future__ import annotations

import psycopg
from fastapi import APIRouter, Depends, Header, HTTPException, Response
from pydantic import BaseModel, Field

from .. import auth
from ..db import get_conn

router = APIRouter(prefix="/auth", tags=["auth"])

EMAIL_PATTERN = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"


def me_json(user: dict) -> dict:
    return {
        "id": user["id"],
        "display_name": user["display_name"],
        "lang": user["lang"],
        "email": user["email"],
        "is_guest": user["email"] is None,
        "is_admin": user["is_admin"],
    }


def session_json(conn: psycopg.Connection, user: dict) -> dict:
    token = auth.create_session(conn, user["id"])
    conn.commit()
    return {"token": token, "user": me_json(user)}


class GuestIn(BaseModel):
    display_name: str = Field(min_length=1, max_length=60)
    lang: str = Field(default="fr", pattern="^(fr|en)$")


@router.post("/guest", status_code=201)
def create_guest(body: GuestIn, conn: psycopg.Connection = Depends(get_conn)) -> dict:
    """First launch: a fresh account with just a name. No email needed to try the app."""
    user = conn.execute(
        "INSERT INTO users (display_name, lang) VALUES (%s, %s) RETURNING *", (body.display_name.strip(), body.lang)
    ).fetchone()
    return session_json(conn, user)


class RegisterIn(BaseModel):
    email: str = Field(pattern=EMAIL_PATTERN, max_length=200)
    password: str = Field(min_length=auth.MIN_PASSWORD_LENGTH, max_length=200)


@router.post("/register")
def register(
    body: RegisterIn, user: dict = Depends(auth.current_user), conn: psycopg.Connection = Depends(get_conn)
) -> dict:
    """Save a guest account with an email + password, keeping all its data."""
    email = auth.normalize_email(body.email)
    taken = conn.execute("SELECT id FROM users WHERE email=%s AND id<>%s", (email, user["id"])).fetchone()
    if taken:
        raise HTTPException(409, "email_taken")
    row = conn.execute(
        "UPDATE users SET email=%s, password_hash=%s WHERE id=%s RETURNING *",
        (email, auth.hash_password(body.password), user["id"]),
    ).fetchone()
    conn.commit()
    return me_json(row)


class LoginIn(BaseModel):
    email: str = Field(max_length=200)
    password: str = Field(max_length=200)


@router.post("/login")
def login(body: LoginIn, conn: psycopg.Connection = Depends(get_conn)) -> dict:
    user = conn.execute("SELECT * FROM users WHERE email=%s", (auth.normalize_email(body.email),)).fetchone()
    if user is None or not auth.verify_password(body.password, user["password_hash"]):
        raise HTTPException(401, "bad_credentials")
    return session_json(conn, user)


@router.post("/demo")
def demo(conn: psycopg.Connection = Depends(get_conn)) -> dict:
    """Development only (DEMO_LOGIN=1): sign in as the seeded demo user with fake history."""
    if not auth.demo_login_enabled():
        raise HTTPException(404, "Not found")
    user = conn.execute("SELECT * FROM users ORDER BY id LIMIT 1").fetchone()
    if user is None:
        raise HTTPException(404, "No demo user: run the seed")
    return session_json(conn, user)


@router.get("/me")
def me(user: dict = Depends(auth.current_user)) -> dict:
    return me_json(user)


@router.post("/logout", status_code=204)
def logout(authorization: str | None = Header(default=None), conn: psycopg.Connection = Depends(get_conn)) -> Response:
    token = auth._bearer(authorization)
    if token:
        conn.execute("DELETE FROM sessions WHERE token_hash=%s", (auth.token_hash(token),))
        conn.commit()
    return Response(status_code=204)


@router.delete("/me", status_code=204)
def delete_account(user: dict = Depends(auth.current_user), conn: psycopg.Connection = Depends(get_conn)) -> Response:
    """Deletes the account and everything personal. Shared price reports stay, but anonymous."""
    conn.execute("UPDATE price_reports SET user_id = NULL WHERE user_id=%s", (user["id"],))
    conn.execute("UPDATE products SET created_by = NULL WHERE created_by=%s", (user["id"],))
    conn.execute("DELETE FROM users WHERE id=%s", (user["id"],))
    conn.commit()
    return Response(status_code=204)

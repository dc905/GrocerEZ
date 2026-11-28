"""API tests run against a real PostgreSQL database.

Set TEST_DATABASE_URL (default: postgresql://grocerez:grocerez@localhost:5432/grocerez_test).
The database is wiped and re-seeded at the start of the test session.
"""

import os

import psycopg
import pytest

TEST_URL = os.environ.get("TEST_DATABASE_URL", "postgresql://grocerez:grocerez@localhost:5432/grocerez_test")


def _ensure_database(url: str) -> None:
    base, name = url.rsplit("/", 1)
    with psycopg.connect(f"{base}/postgres", autocommit=True) as conn:
        exists = conn.execute("SELECT 1 FROM pg_database WHERE datname=%s", (name,)).fetchone()
        if not exists:
            conn.execute(f'CREATE DATABASE "{name}"')


@pytest.fixture(scope="session")
def client():
    _ensure_database(TEST_URL)
    os.environ["DATABASE_URL"] = TEST_URL
    os.environ["DEMO_LOGIN"] = "1"

    from fastapi.testclient import TestClient

    from app.db import connect
    from app.main import app
    from app.seed import seed

    with connect(TEST_URL) as conn:
        seed(conn)
    with TestClient(app) as c:
        # Most tests act as the seeded demo user (id 1).
        token = c.post("/auth/demo").json()["token"]
        c.headers["Authorization"] = f"Bearer {token}"
        yield c

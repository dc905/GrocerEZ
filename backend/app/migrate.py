"""Tiny migration runner, so the schema can change without wiping testers' data.

    python -m app.migrate            # apply pending migrations (DATABASE_URL)
    python -m app.migrate --status   # list applied / pending

How it works
------------
* `db/schema.sql` is always the full, current schema. A fresh database (seed)
  is created from it and every migration is marked as already applied.
* Each schema change ALSO gets a file `db/migrations/NNNN_short_name.sql`
  with the ALTER statements that take an existing database to the new schema.
* The server runs pending migrations on start (see the Dockerfile), each in
  its own transaction, in file-name order. Applied names live in
  `schema_migrations`.
"""

from __future__ import annotations

import sys
from pathlib import Path

import psycopg

from .db import connect

MIGRATIONS = Path(__file__).resolve().parent.parent / "db" / "migrations"

TABLE = """CREATE TABLE IF NOT EXISTS schema_migrations (
    name        TEXT PRIMARY KEY,
    applied_at  TIMESTAMPTZ NOT NULL DEFAULT now()
)"""


def migration_files(folder: Path = MIGRATIONS) -> list[Path]:
    return sorted(p for p in folder.glob("*.sql") if p.name[:4].isdigit())


def applied(conn: psycopg.Connection) -> set[str]:
    conn.execute(TABLE)
    return {r["name"] for r in conn.execute("SELECT name FROM schema_migrations")}


def mark_all_applied(conn: psycopg.Connection, folder: Path = MIGRATIONS) -> None:
    """Called by the seed: a database built from schema.sql is already up to date."""
    conn.execute(TABLE)
    for f in migration_files(folder):
        conn.execute("INSERT INTO schema_migrations (name) VALUES (%s) ON CONFLICT DO NOTHING", (f.name,))


def pending(conn: psycopg.Connection, folder: Path = MIGRATIONS) -> list[Path]:
    done = applied(conn)
    conn.commit()
    return [f for f in migration_files(folder) if f.name not in done]


def migrate(conn: psycopg.Connection, folder: Path = MIGRATIONS) -> list[str]:
    """Apply every pending migration. Stops at the first failure (nothing of it is kept)."""
    ran = []
    for f in pending(conn, folder):
        with conn.transaction():
            conn.execute(f.read_text())
            conn.execute("INSERT INTO schema_migrations (name) VALUES (%s)", (f.name,))
        ran.append(f.name)
    conn.commit()
    return ran


if __name__ == "__main__":
    with connect() as c:
        if "--status" in sys.argv:
            done = applied(c)
            for f in migration_files():
                print(("applied  " if f.name in done else "PENDING  ") + f.name)
        else:
            names = migrate(c)
            print("Migrations applied: " + (", ".join(names) if names else "none (up to date)"))

"""Admin commands (uses DATABASE_URL):

python -m app.admin make-admin you@example.com      # after signing up with that email in the app
python -m app.admin import-flyer deals.csv          # flyer deals, format in app/flyers.py
python -m app.admin import-flyer deals.csv --dry-run
python -m app.admin stats                            # testers, prices, products
"""

from __future__ import annotations

import sys
from pathlib import Path

from . import flyers, services
from .db import connect
from .routers.products import import_flyer_deals


def make_admin(email: str) -> int:
    with connect() as conn:
        row = conn.execute(
            "UPDATE users SET is_admin = true WHERE email = %s RETURNING id", (email.strip().lower(),)
        ).fetchone()
        conn.commit()
    if not row:
        print(f"No account with the email {email}. Sign up in the app first (Profile → Save my account).")
        return 1
    print(f"{email} is now an admin.")
    return 0


def import_flyer(path: str, dry_run: bool) -> int:
    deals, errors = flyers.parse_csv(Path(path).read_text(encoding="utf-8-sig"), services.now_utc().date())
    with connect() as conn:
        inserted, more = import_flyer_deals(conn, deals) if deals else (0, [])
        errors += more
        if errors or dry_run:
            conn.rollback()
        else:
            conn.commit()
    for e in errors:
        print(e)
    if errors:
        print(f"Nothing saved: fix the {len(errors)} line(s) above and run it again.")
        return 1
    print(f"{'Checked' if dry_run else 'Imported'} {inserted} deal(s).")
    return 0


def stats() -> int:
    with connect() as conn:
        q = lambda sql: conn.execute(sql).fetchone()["n"]  # noqa: E731
        print("Accounts:          ", q("SELECT count(*) AS n FROM users"))
        print("  with an email:   ", q("SELECT count(*) AS n FROM users WHERE email IS NOT NULL"))
        print("Products:          ", q("SELECT count(*) AS n FROM products"))
        print("  added by scans:  ", q("SELECT count(*) AS n FROM products WHERE created_by IS NOT NULL"))
        print("Price reports:     ", q("SELECT count(*) AS n FROM price_reports"))
        print(
            "  last 7 days:     ",
            q("SELECT count(*) AS n FROM price_reports WHERE observed_at > now() - interval '7 days'"),
        )
        print("Products with a price:", q("SELECT count(DISTINCT product_id) AS n FROM price_reports"))
    return 0


def main(argv: list[str]) -> int:
    if len(argv) >= 2 and argv[0] == "make-admin":
        return make_admin(argv[1])
    if len(argv) >= 2 and argv[0] == "import-flyer":
        return import_flyer(argv[1], "--dry-run" in argv)
    if argv[:1] == ["stats"]:
        return stats()
    print(__doc__)
    return 2


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

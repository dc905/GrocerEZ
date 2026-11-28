"""Create the schema and load data.

    python -m app.seed               # DEMO: catalogue + 90 days of FAKE prices + demo user
    python -m app.seed --real        # REAL: catalogue only (stores, products, recipes), no prices, no users
    python -m app.seed --if-empty    # only if the database is empty (used when the server starts)

Both wipe the database first. In demo mode the price history is generated
(receipts, scans and weekly flyer sales) so every screen has something to show.
Real mode is what testers get: every price in it was reported by a person.
"""

from __future__ import annotations

import os
import random
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import psycopg

from . import pricing
from . import seed_data as sd
from .db import connect
from .migrate import mark_all_applied

SCHEMA = Path(__file__).resolve().parent.parent / "db" / "schema.sql"
HISTORY_DAYS = 90

# Always on sale "this week", so the demo has deals to show.
FORCED_SALES = [
    ("chicken-thighs-1kg", "superc", 0.70),
    ("sansnom-eggs-12", "maxi", 0.80),
    ("selection-cheddar-400", "metro", 0.72),
    ("bananas-1kg", "iga", 0.75),
    ("barilla-spaghetti-900", "provigo", 0.60),
]


def qc_round(cents: float) -> int:
    """Shelf-style prices: 4.99, 5.49... (ends in 9)."""
    return max(9, int(round(cents / 10.0)) * 10 - 1)


def flyer_week_start(d: date) -> date:
    """Quebec flyers run Thursday to Wednesday."""
    return d - timedelta(days=(d.weekday() - 3) % 7)


def availability(product: tuple, store_slug: str, rng: random.Random) -> bool:
    brand, popularity = product[4], product[9]
    if brand in sd.STORE_BRANDS:
        return store_slug in sd.STORE_BRANDS[brand]
    if popularity == 3:
        return True
    return rng.random() > 0.08


def generate_reports(now: datetime, seed: int = 42) -> list[dict]:
    """Every row is one price observation, like a receipt line or a flyer entry."""
    rng = random.Random(seed)
    multipliers = {s[0]: s[3] for s in sd.STORES}
    forced = {(p, s): r for p, s, r in FORCED_SALES}
    this_week = flyer_week_start(now.date())
    rows: list[dict] = []

    for product in sd.PRODUCTS:
        slug, base, popularity = product[0], product[8], product[9]
        for store_slug in multipliers:
            if not availability(product, store_slug, rng):
                continue
            offset = 1 + rng.uniform(-0.04, 0.04)
            mode = rng.random()
            is_forced = (slug, store_slug) in forced
            sparse = not is_forced and mode < 0.12  # only one report: low confidence
            stale = not is_forced and 0.12 <= mode < 0.18  # nothing recent: stale

            pair_price = base * multipliers[store_slug] * offset

            def regular_on(day_ago: float, pair_price: float = pair_price) -> int:
                trend = 1 + 0.05 * (HISTORY_DAYS - day_ago) / HISTORY_DAYS  # prices creep up over time
                return qc_round(pair_price * trend)

            # Weekly flyer sales.
            sales: dict[date, tuple[int, date]] = {}
            week = flyer_week_start((now - timedelta(days=HISTORY_DAYS)).date())
            while week <= this_week:
                ratio = None
                if (slug, store_slug) in forced and week == this_week:
                    ratio = forced[(slug, store_slug)]
                elif week != this_week and rng.random() < (0.16 if popularity == 3 else 0.10):
                    ratio = rng.uniform(0.70, 0.85)
                if ratio is not None:
                    day_ago = (now.date() - week).days
                    price = qc_round(regular_on(day_ago) * ratio)
                    sales[week] = (price, week + timedelta(days=6))
                week += timedelta(days=7)

            for week, (price, until) in sales.items():
                seen = datetime.combine(week, datetime.min.time(), tzinfo=UTC) + timedelta(hours=8)
                seen = min(seen, now - timedelta(hours=1))  # a flyer starting today was published earlier
                if not stale and not (sparse and week != this_week):
                    rows.append(
                        dict(
                            product=slug,
                            store=store_slug,
                            price_cents=price,
                            kind="sale",
                            source="flyer",
                            observed_at=seen,
                            valid_until=until,
                        )
                    )

            # Shopper reports (receipts, barcode scans, manual entries).
            if sparse:
                days_ago_list = [rng.uniform(1, 20)]
            elif stale:
                days_ago_list = sorted(rng.uniform(40, HISTORY_DAYS) for _ in range(rng.randint(1, 3)))
            else:
                gap = {3: (1, 4), 2: (3, 9), 1: (6, 18)}[popularity]
                days_ago_list = []
                d = rng.uniform(0, gap[0] + 1)
                while d < HISTORY_DAYS:
                    days_ago_list.append(d)
                    d += rng.uniform(*gap)

            for day_ago in days_ago_list:
                seen = now - timedelta(days=day_ago)
                seen = seen.replace(hour=rng.randint(9, 20), minute=rng.randint(0, 59), second=0, microsecond=0)
                if seen > now:
                    seen = now - timedelta(minutes=30)
                week = flyer_week_start(seen.date())
                source = rng.choices(["receipt", "scan", "manual"], weights=[7, 2, 1])[0]
                if week in sales and seen.date() <= sales[week][1]:
                    rows.append(
                        dict(
                            product=slug,
                            store=store_slug,
                            price_cents=sales[week][0],
                            kind="sale",
                            source=source,
                            observed_at=seen,
                            valid_until=sales[week][1],
                        )
                    )
                else:
                    price = regular_on(day_ago)
                    if rng.random() < 0.08:  # people make typos; the median absorbs them
                        price = qc_round(price + rng.choice([-50, 50, 100]))
                    rows.append(
                        dict(
                            product=slug,
                            store=store_slug,
                            price_cents=price,
                            kind="regular",
                            source=source,
                            observed_at=seen,
                            valid_until=None,
                        )
                    )
    return rows


def seed(conn: psycopg.Connection, now: datetime | None = None, demo: bool = True) -> None:
    now = now or datetime.now(UTC)
    conn.execute("DROP TABLE IF EXISTS schema_migrations")
    conn.execute(SCHEMA.read_text())
    mark_all_applied(conn)  # schema.sql is already the latest version
    store_ids: dict[str, int] = {}
    for slug, name, color, _ in sd.STORES:
        store_ids[slug] = conn.execute(
            "INSERT INTO stores (slug, name, color) VALUES (%s, %s, %s) RETURNING id", (slug, name, color)
        ).fetchone()["id"]

    for slug, g in sd.GROUPS.items():
        (
            name_en,
            name_fr,
            emoji,
            category,
            unit,
            animal,
            allergens,
            traces,
            kcal,
            carbs,
            sugars,
            fibre,
            protein,
            swipe,
        ) = g
        conn.execute(
            """INSERT INTO ingredient_groups (slug, name_en, name_fr, emoji, category, unit, animal, allergens, traces,
                   kcal, carbs_g, sugars_g, fibre_g, protein_g, swipeable)
               VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
            (slug, *g),
        )

    product_ids: dict[str, int] = {}
    for i, p in enumerate(sd.PRODUCTS):
        slug, group, name_en, name_fr, brand, category, size, unit, _, _, emoji, nutri = p
        brand_store = sd.STORE_BRANDS.get(brand, [None])[0]
        product_ids[slug] = conn.execute(
            """INSERT INTO products (slug, group_slug, name_en, name_fr, brand, category, size_value,
                   size_unit, store_brand_of, barcode, nutriscore, emoji)
               VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING id""",
            (
                slug,
                group,
                name_en,
                name_fr,
                brand,
                category,
                size,
                unit,
                store_ids.get(brand_store) if brand_store else None,
                f"06{i:010d}" if demo else None,  # demo barcodes are fake; real ones come from scans
                nutri,
                emoji,
            ),
        ).fetchone()["id"]

    reports = generate_reports(now) if demo else []
    with conn.cursor() as cur:
        with cur.copy(
            "COPY price_reports (product_id, store_id, price_cents, kind, source, observed_at, valid_until) FROM STDIN"
        ) as copy:
            for r in reports:
                copy.write_row(
                    (
                        product_ids[r["product"]],
                        store_ids[r["store"]],
                        r["price_cents"],
                        r["kind"],
                        r["source"],
                        r["observed_at"],
                        r["valid_until"],
                    )
                )

    for slug, t_en, t_fr, emoji, minutes, servings, tags, ingredients, s_en, s_fr in sd.RECIPES:
        rid = conn.execute(
            """INSERT INTO recipes (slug, title_en, title_fr, emoji, minutes, servings, tags, steps_en, steps_fr)
               VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING id""",
            (slug, t_en, t_fr, emoji, minutes, servings, [t for t in tags if not t.startswith("diet:")], s_en, s_fr),
        ).fetchone()["id"]
        for group, qty, pantry in ingredients:
            conn.execute(
                "INSERT INTO recipe_ingredients (recipe_id, group_slug, quantity, pantry) VALUES (%s,%s,%s,%s)",
                (rid, group, qty, pantry),
            )

    if not demo:
        conn.commit()
        return

    u = sd.DEMO_USER
    uid = conn.execute(
        """INSERT INTO users (display_name, lang, neighbourhood, favourite_store_ids)
           VALUES (%s,%s,%s,%s) RETURNING id""",
        (u["display_name"], u["lang"], u["neighbourhood"], [store_ids[s] for s in u["favourite_stores"]]),
    ).fetchone()["id"]
    for group, qty in sd.DEMO_LIST:
        conn.execute(
            "INSERT INTO shopping_list_items (user_id, group_slug, quantity) VALUES (%s,%s,%s)", (uid, group, qty)
        )
    for row in demo_purchases(reports, now):
        conn.execute(
            """INSERT INTO purchases (user_id, group_slug, store_id, quantity, paid_cents, reference_cents, source,
                   purchased_at) VALUES (%s,%s,%s,%s,%s,%s,'list',%s)""",
            (uid, row["group"], store_ids[row["store"]], row["quantity"], row["paid"], row["reference"], row["at"]),
        )
    conn.commit()


def demo_purchases(reports: list[dict], now: datetime, count: int = 24, seed: int = 7) -> list[dict]:
    """Fake shopping history for the demo user, so the savings card has numbers.
    Each purchase is the cheapest price that day vs the average across stores."""
    rng = random.Random(seed)
    group_of = {p[0]: p[1] for p in sd.PRODUCTS}
    by_group: dict[str, list[pricing.Report]] = {}
    product_of: dict[int, str] = {}
    for r in reports:
        rep = pricing.Report(
            sd_store_index(r["store"]), r["price_cents"], r["kind"], r["source"], r["observed_at"], r["valid_until"]
        )
        by_group.setdefault(group_of[r["product"]], []).append(rep)
        product_of[id(rep)] = r["product"]
    stores = [s[0] for s in sd.STORES]
    groups = [g for g, _ in sd.DEMO_LIST] + ["broccoli", "onions", "pasta", "yogurt-greek", "ground-beef"]
    out = []
    for _ in range(count):
        group = rng.choice(groups)
        at = now - timedelta(days=rng.uniform(1, 75))
        per_store: dict[int, int] = {}
        # cheapest pack in the group at each store on that day
        products: dict[str, list[pricing.Report]] = {}
        for rep in by_group[group]:
            products.setdefault(product_of[id(rep)], []).append(rep)
        for reps in products.values():
            for sp in pricing.prices_by_store(reps, at):
                per_store[sp.store_id] = min(per_store.get(sp.store_id, sp.price_cents), sp.price_cents)
        if len(per_store) < 2:
            continue
        store_idx, paid = min(per_store.items(), key=lambda kv: kv[1])
        out.append(
            dict(
                group=group,
                store=stores[store_idx],
                quantity=rng.choice([1, 1, 1, 2]),
                paid=paid,
                reference=pricing.reference_price(list(per_store.values())),
                at=at,
            )
        )
    return out


def sd_store_index(slug: str) -> int:
    return [s[0] for s in sd.STORES].index(slug)


def is_seeded(conn: psycopg.Connection) -> bool:
    row = conn.execute("SELECT to_regclass('public.price_reports') AS t").fetchone()
    return row["t"] is not None and conn.execute("SELECT count(*) AS n FROM stores").fetchone()["n"] > 0


if __name__ == "__main__":
    import sys

    with connect() as c:
        if "--if-empty" in sys.argv and is_seeded(c):
            print("Database already has data: skipping seed (run without --if-empty to reset).")
            raise SystemExit(0)
        real = "--real" in sys.argv or os.environ.get("SEED_MODE") == "real"
        seed(c, demo=not real)
        n = c.execute("SELECT count(*) AS n FROM price_reports").fetchone()["n"]
        mode = "REAL (no prices yet)" if real else "DEMO (fake prices)"
        print(f"Seeded {mode}: {len(sd.PRODUCTS)} products, {len(sd.RECIPES)} recipes, {n} price reports.")

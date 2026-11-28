from __future__ import annotations

import re
from datetime import UTC, date, datetime, time, timedelta

import psycopg
from fastapi import APIRouter, Depends, HTTPException
from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field, model_validator

from .. import auth, flyers, off, pricing, services
from ..db import get_conn

router = APIRouter(tags=["products"])

# A whole cart typed in at the store fits easily; more looks like a script.
MAX_REPORTS_PER_HOUR = 120


@router.get("/stores")
def list_stores(conn: psycopg.Connection = Depends(get_conn)) -> list[dict]:
    return list(services.stores(conn).values())


@router.get("/groups")
def list_groups(conn: psycopg.Connection = Depends(get_conn)) -> list[dict]:
    return [{"group_slug": g, **v} for g, v in sorted(services.group_names(conn).items())]


@router.get("/products")
def search_products(
    q: str = "", category: str | None = None, conn: psycopg.Connection = Depends(get_conn)
) -> list[dict]:
    store_map = services.stores(conn)
    needle = services.normalize(q.strip())
    prods = [
        p
        for p in services.products(conn)
        if (not category or p["category"] == category)
        and (
            not needle
            or needle in services.normalize(f"{p['name_en']} {p['name_fr']} {p['brand']} {p['group_slug'] or ''}")
            or needle == p["barcode"]
        )
    ]
    prices = services.current_prices(conn, [p["id"] for p in prods])
    return [services.product_summary(p, prices.get(p["id"], []), store_map) for p in prods]


@router.get("/products/{product_id}")
def product_detail(product_id: int, conn: psycopg.Connection = Depends(get_conn)) -> dict:
    found = services.products(conn, [product_id])
    if not found:
        raise HTTPException(404, "Product not found")
    product = found[0]
    store_map = services.stores(conn)
    now = services.now_utc()
    reports = services.reports_by_product(conn, [product_id]).get(product_id, [])
    by_store = pricing.prices_by_store(reports, now)

    history_daily = pricing.daily_best_prices(reports, now, 90)
    best = by_store[0] if by_store else None
    label = pricing.price_label(best.price_cents, history_daily) if best else "normal"

    # Same group = real substitutes (e.g. store brand vs national brand).
    siblings = [
        p for p in services.products(conn) if p["group_slug"] == product["group_slug"] and p["id"] != product_id
    ]
    sib_prices = services.current_prices(conn, [p["id"] for p in siblings])
    alternatives = [services.product_summary(p, sib_prices.get(p["id"], []), store_map) for p in siblings]
    alternatives = [a for a in alternatives if a["best"]]
    alternatives.sort(key=lambda a: a["best"]["unit_price_cents"])

    used_in = conn.execute(
        """SELECT r.id, r.slug, r.title_en, r.title_fr, r.emoji FROM recipes r
           JOIN recipe_ingredients ri ON ri.recipe_id = r.id
           WHERE ri.group_slug = %s AND NOT ri.pantry ORDER BY r.id""",
        (product["group_slug"],),
    ).fetchall()

    priced_ids = {sp.store_id for sp in by_store}
    recent = [r for r in reports if (now - r.observed_at) <= timedelta(days=30)]
    return {
        "product": {
            **services.product_summary(product, by_store, store_map),
            "barcode": product["barcode"],
            "nutriscore": product["nutriscore"],
        },
        "label": label,
        "range_90d": {"low_cents": min(history_daily), "high_cents": max(history_daily)} if history_daily else None,
        "by_store": [services.store_price_json(sp, store_map[sp.store_id], product) for sp in by_store],
        "missing_stores": [s["name"] for sid, s in store_map.items() if sid not in priced_ids],
        "missing_store_ids": [sid for sid in store_map if sid not in priced_ids],
        "reports_30d": len(recent),
        "history": pricing.weekly_history(reports, now, 12),
        "alternatives": alternatives,
        "used_in": used_in,
        "group": health_json(product, services.groups(conn).get(product["group_slug"] or "")),
    }


def health_json(product: dict, group: dict | None) -> dict:
    """Allergens and nutrition: the product's own (Open Food Facts) when known,
    merged with its group's. `source` tells the app which values it shows."""
    own_n = product.get("nutrition_100")
    allergens = set(group["allergens"] if group else ()) | set(product.get("allergens") or ())
    traces = set(group["traces"] if group else ()) | set(product.get("traces") or ())
    if own_n:
        nutrition, basis, source = own_n, ("ml" if product["size_unit"] == "ml" else "g"), "product"
    elif group:
        nutrition = {k: group[k] for k in ("kcal", "carbs_g", "sugars_g", "fibre_g", "protein_g")}
        basis, source = group["unit"], "generic"
    else:
        nutrition, basis, source = None, None, None
    return {
        "slug": group["slug"] if group else None,
        "allergens": sorted(allergens),
        "traces": sorted(traces),
        # True when we have no allergen data at all: the app says "check the label".
        "allergens_unknown": group is None and product.get("allergens") is None,
        "animal": group["animal"] if group else None,
        "nutrition_basis": basis,
        "nutrition": nutrition,
        "nutrition_source": source,
    }


class PriceReportIn(BaseModel):
    store_id: int
    price_cents: int = Field(gt=0, lt=100_000)
    kind: str = Field(default="regular", pattern="^(regular|sale)$")
    source: str = Field(default="manual", pattern="^(receipt|flyer|scan|manual)$")
    valid_until: date | None = None

    @model_validator(mode="after")
    def sale_needs_end_date(self) -> PriceReportIn:
        if self.kind == "sale" and self.valid_until is None:
            raise ValueError("A sale price needs valid_until")
        return self


@router.post("/products/{product_id}/reports", status_code=201)
def report_price(
    product_id: int,
    body: PriceReportIn,
    user: dict = Depends(auth.current_user),
    conn: psycopg.Connection = Depends(get_conn),
) -> dict:
    """Crowdsourcing: submit or confirm a price. Returns the store's updated price."""
    found = services.products(conn, [product_id])
    if not found:
        raise HTTPException(404, "Product not found")
    store_map = services.stores(conn)
    if body.store_id not in store_map:
        raise HTTPException(422, "Unknown store")
    if body.kind == "sale" and body.valid_until and body.valid_until < services.now_utc().date():
        raise HTTPException(422, "This sale is already over")
    recent = conn.execute(
        "SELECT count(*) AS n FROM price_reports WHERE user_id=%s AND observed_at > now() - interval '1 hour'",
        (user["id"],),
    ).fetchone()["n"]
    if recent >= MAX_REPORTS_PER_HOUR:
        raise HTTPException(429, "too_many_reports")
    conn.execute(
        """INSERT INTO price_reports (product_id, store_id, price_cents, kind, source, valid_until, user_id)
           VALUES (%s,%s,%s,%s,%s,%s,%s)""",
        (product_id, body.store_id, body.price_cents, body.kind, body.source, body.valid_until, user["id"]),
    )
    conn.commit()
    reports = [
        r for r in services.reports_by_product(conn, [product_id]).get(product_id, []) if r.store_id == body.store_id
    ]
    sp = pricing.current_store_price(reports, services.now_utc())
    return services.store_price_json(sp, store_map[body.store_id], found[0])  # type: ignore[arg-type]


# --------------------------------------------------------------------------
# Barcodes: known product, Open Food Facts suggestion, or unknown
# --------------------------------------------------------------------------


def find_by_barcode(conn: psycopg.Connection, code: str) -> dict | None:
    row = conn.execute(
        "SELECT id FROM products WHERE barcode = ANY(%s) ORDER BY id LIMIT 1", (off.barcode_variants(code),)
    ).fetchone()
    return services.products(conn, [row["id"]])[0] if row else None


def lookup_off(code: str) -> off.OffProduct | None:
    """Indirection so tests can replace the network call."""
    return off.fetch_product(code)


@router.get("/barcodes/{raw}")
def scan_barcode(raw: str, _: dict = Depends(auth.current_user), conn: psycopg.Connection = Depends(get_conn)) -> dict:
    """What the scanner calls. `status`:
    * known: we have this product (with its prices)
    * suggestion: Open Food Facts knows it; the app asks the person to confirm and add it
    * unknown: nobody knows it; the app asks for the name and size
    """
    code = off.normalize_barcode(raw)
    if code is None:
        raise HTTPException(422, "Not a product barcode")
    existing = find_by_barcode(conn, code)
    if existing:
        prices = services.current_prices(conn, [existing["id"]]).get(existing["id"], [])
        return {
            "status": "known",
            "barcode": code,
            "product": services.product_summary(existing, prices, services.stores(conn)),
        }
    found = lookup_off(code)
    if found is None:
        return {"status": "unknown", "barcode": code}
    names = {slug: (g["name_en"], g["name_fr"]) for slug, g in services.groups(conn).items()}
    return {
        "status": "suggestion",
        "barcode": code,
        "suggestion": {
            **found.json(),
            "group_slug": off.suggest_group(f"{found.name_fr} {found.name_en}", found.categories, names),
        },
    }


class ProductIn(BaseModel):
    barcode: str | None = None
    name_fr: str = Field(min_length=2, max_length=120)
    name_en: str | None = Field(default=None, max_length=120)
    brand: str = Field(default="", max_length=60)
    size_value: float = Field(gt=0, lt=100_000)
    size_unit: str = Field(pattern="^(g|ml|unit)$")
    group_slug: str | None = None


def slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", services.normalize(text)).strip("-")[:60] or "product"


@router.post("/products", status_code=201)
def create_product(
    body: ProductIn, user: dict = Depends(auth.current_user), conn: psycopg.Connection = Depends(get_conn)
) -> dict:
    """Add a product after a scan. Allergens and nutrition come from Open Food Facts
    on the server (never from the phone), so nobody can type in wrong allergy data."""
    code = off.normalize_barcode(body.barcode) if body.barcode else None
    if body.barcode and code is None:
        raise HTTPException(422, "Not a product barcode")
    if code:
        existing = find_by_barcode(conn, code)
        if existing:  # someone added it a second ago: just use it
            prices = services.current_prices(conn, [existing["id"]]).get(existing["id"], [])
            return services.product_summary(existing, prices, services.stores(conn))
    groups = services.groups(conn)
    if body.group_slug is not None and body.group_slug not in groups:
        raise HTTPException(422, "Unknown group")
    group = groups.get(body.group_slug or "")
    found = lookup_off(code) if code else None
    base = slugify(f"{body.brand} {body.name_fr}")
    slug, n = base, 1
    while conn.execute("SELECT 1 FROM products WHERE slug=%s", (slug,)).fetchone():
        n += 1
        slug = f"{base}-{n}"
    row = conn.execute(
        """INSERT INTO products (slug, group_slug, name_en, name_fr, brand, category, size_value, size_unit,
               barcode, nutriscore, emoji, image_url, allergens, traces, nutrition_100, off_synced_at, created_by)
           VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING id""",
        (
            slug,
            body.group_slug,
            (body.name_en or body.name_fr).strip(),
            body.name_fr.strip(),
            body.brand.strip(),
            group["category"] if group else "other",
            body.size_value,
            body.size_unit,
            code,
            found.nutriscore if found else None,
            group["emoji"] if group else "🛒",
            found.image_url if found else None,
            found.allergens if found else None,
            found.traces if found else None,
            Jsonb(found.nutrition_100) if found and found.nutrition_100 else None,
            services.now_utc() if found else None,
            user["id"],
        ),
    ).fetchone()
    conn.commit()
    product = services.products(conn, [row["id"]])[0]
    return services.product_summary(product, [], services.stores(conn))


# --------------------------------------------------------------------------
# Flyer import (admins)
# --------------------------------------------------------------------------

MONTREAL_OFFSET = timedelta(hours=-5)


def import_flyer_deals(conn: psycopg.Connection, deals: list[flyers.FlyerDeal]) -> tuple[int, list[str]]:
    """Insert parsed deals as price reports (source 'flyer'). Returns (inserted, errors)."""
    store_ids = {s["slug"]: sid for sid, s in services.stores(conn).items()}
    errors: list[str] = []
    inserted = 0
    for d in deals:
        if d.store not in store_ids:
            errors.append(f"Line {d.line}: unknown store '{d.store}' (use: {', '.join(sorted(store_ids))})")
            continue
        code = off.normalize_barcode(d.product) if d.product.isdigit() else None
        row = (
            conn.execute("SELECT id FROM products WHERE barcode = ANY(%s)", (off.barcode_variants(code),)).fetchone()
            if code
            else conn.execute("SELECT id FROM products WHERE slug=%s", (d.product,)).fetchone()
        )
        if not row:
            errors.append(f"Line {d.line}: unknown product '{d.product}'")
            continue
        # The flyer starts at midnight, Montreal time.
        seen = datetime.combine(d.valid_from, time.min, tzinfo=UTC) - MONTREAL_OFFSET
        conn.execute(
            """INSERT INTO price_reports (product_id, store_id, price_cents, kind, source, observed_at, valid_until)
               VALUES (%s,%s,%s,'sale','flyer',%s,%s)""",
            (row["id"], store_ids[d.store], d.price_cents, seen, d.valid_until),
        )
        if d.regular_cents:
            conn.execute(
                """INSERT INTO price_reports (product_id, store_id, price_cents, kind, source, observed_at)
                   VALUES (%s,%s,%s,'regular','flyer',%s)""",
                (row["id"], store_ids[d.store], d.regular_cents, seen),
            )
        inserted += 1
    return inserted, errors


class FlyerIn(BaseModel):
    csv: str = Field(min_length=1, max_length=500_000)
    dry_run: bool = False


@router.post("/admin/flyers")
def admin_import_flyers(
    body: FlyerIn, _: dict = Depends(auth.require_admin), conn: psycopg.Connection = Depends(get_conn)
) -> dict:
    """All or nothing: if any line has a problem, nothing is saved and every problem is listed."""
    deals, errors = flyers.parse_csv(body.csv, services.now_utc().date())
    inserted, more = import_flyer_deals(conn, deals) if deals else (0, [])
    errors += more
    if errors or body.dry_run:
        conn.rollback()
        return {"inserted": 0, "valid": len(deals) - len(more), "errors": errors}
    conn.commit()
    return {"inserted": inserted, "valid": inserted, "errors": []}

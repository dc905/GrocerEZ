from __future__ import annotations

from datetime import date, timedelta

import psycopg
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, model_validator

from .. import pricing, services
from ..db import get_conn

router = APIRouter(tags=["products"])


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
            not needle or needle in services.normalize(f"{p['name_en']} {p['name_fr']} {p['brand']} {p['group_slug']}")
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

    group = services.groups(conn)[product["group_slug"]]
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
        "reports_30d": len(recent),
        "history": pricing.weekly_history(reports, now, 12),
        "alternatives": alternatives,
        "used_in": used_in,
        "group": {
            "slug": group["slug"],
            "allergens": group["allergens"],
            "traces": group["traces"],
            "animal": group["animal"],
            # Nutrition per 100 g / 100 ml, or per unit. Approximate generic values for now.
            "nutrition_basis": group["unit"],
            "nutrition": {k: group[k] for k in ("kcal", "carbs_g", "sugars_g", "fibre_g", "protein_g")},
        },
    }


class PriceReportIn(BaseModel):
    store_id: int
    price_cents: int = Field(gt=0, lt=100_000)
    kind: str = Field(default="regular", pattern="^(regular|sale)$")
    source: str = Field(default="manual", pattern="^(receipt|flyer|scan|manual)$")
    valid_until: date | None = None
    user_id: int | None = None

    @model_validator(mode="after")
    def sale_needs_end_date(self) -> PriceReportIn:
        if self.kind == "sale" and self.valid_until is None:
            raise ValueError("A sale price needs valid_until")
        return self


@router.post("/products/{product_id}/reports", status_code=201)
def report_price(product_id: int, body: PriceReportIn, conn: psycopg.Connection = Depends(get_conn)) -> dict:
    """Crowdsourcing: submit or confirm a price. Returns the store's updated price."""
    found = services.products(conn, [product_id])
    if not found:
        raise HTTPException(404, "Product not found")
    store_map = services.stores(conn)
    if body.store_id not in store_map:
        raise HTTPException(422, "Unknown store")
    conn.execute(
        """INSERT INTO price_reports (product_id, store_id, price_cents, kind, source, valid_until, user_id)
           VALUES (%s,%s,%s,%s,%s,%s,%s)""",
        (product_id, body.store_id, body.price_cents, body.kind, body.source, body.valid_until, body.user_id),
    )
    conn.commit()
    reports = [
        r for r in services.reports_by_product(conn, [product_id]).get(product_id, []) if r.store_id == body.store_id
    ]
    sp = pricing.current_store_price(reports, services.now_utc())
    return services.store_price_json(sp, store_map[body.store_id], found[0])  # type: ignore[arg-type]

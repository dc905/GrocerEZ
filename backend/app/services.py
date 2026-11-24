"""Database reads that feed the pure logic in pricing.py and taste.py."""

from __future__ import annotations

import unicodedata
from datetime import UTC, datetime, timedelta

import psycopg

from . import pricing
from .dietary import GroupInfo
from .pricing import Offer, Report, StorePrice


def now_utc() -> datetime:
    return datetime.now(UTC)


def normalize(text: str) -> str:
    """Lowercase and strip accents, so 'oeufs', 'œufs' and 'OEUFS' all match."""
    text = text.lower().replace("œ", "oe").replace("æ", "ae")
    return "".join(c for c in unicodedata.normalize("NFD", text) if unicodedata.category(c) != "Mn")


def stores(conn: psycopg.Connection) -> dict[int, dict]:
    return {r["id"]: r for r in conn.execute("SELECT id, slug, name, color FROM stores ORDER BY id")}


def products(conn: psycopg.Connection, ids: list[int] | None = None) -> list[dict]:
    if ids is None:
        rows = conn.execute("SELECT * FROM products ORDER BY id").fetchall()
    else:
        rows = conn.execute("SELECT * FROM products WHERE id = ANY(%s) ORDER BY id", (ids,)).fetchall()
    for r in rows:
        r["size_value"] = float(r["size_value"])
    return rows


def reports_by_product(
    conn: psycopg.Connection, product_ids: list[int] | None = None, days: int = 120
) -> dict[int, list[Report]]:
    since = now_utc() - timedelta(days=days)
    sql = """SELECT product_id, store_id, price_cents, kind, source, observed_at, valid_until
             FROM price_reports WHERE observed_at >= %s"""
    params: list = [since]
    if product_ids is not None:
        sql += " AND product_id = ANY(%s)"
        params.append(product_ids)
    out: dict[int, list[Report]] = {}
    for r in conn.execute(sql, params):
        out.setdefault(r["product_id"], []).append(
            Report(r["store_id"], r["price_cents"], r["kind"], r["source"], r["observed_at"], r["valid_until"])
        )
    return out


def current_prices(conn: psycopg.Connection, product_ids: list[int] | None = None) -> dict[int, list[StorePrice]]:
    now = now_utc()
    return {pid: pricing.prices_by_store(rs, now) for pid, rs in reports_by_product(conn, product_ids).items()}


def group_offers(conn: psycopg.Connection) -> tuple[dict[str, list[Offer]], dict[int, dict]]:
    """Every product of every group at every store, at today's price."""
    prods = {p["id"]: p for p in products(conn)}
    offers: dict[str, list[Offer]] = {}
    for pid, prices in current_prices(conn).items():
        p = prods[pid]
        for sp in prices:
            offers.setdefault(p["group_slug"], []).append(
                Offer(pid, f"{p['brand']} {p['name_en']}", sp.store_id, sp.price_cents, p["size_value"], sp.kind)
            )
    return offers, prods


def cheapest_by_group(offers: dict[str, list[Offer]]) -> dict[str, dict[int, Offer]]:
    """group -> store -> cheapest single pack in that group at that store."""
    out: dict[str, dict[int, Offer]] = {}
    for group, items in offers.items():
        for o in items:
            cur = out.setdefault(group, {}).get(o.store_id)
            if cur is None or o.price_cents < cur.price_cents:
                out[group][o.store_id] = o
    return out


def groups(conn: psycopg.Connection) -> dict[str, dict]:
    """Every ingredient group with names, allergens and nutrition."""
    return {r["slug"]: r for r in conn.execute("SELECT * FROM ingredient_groups ORDER BY slug")}


def group_names(conn: psycopg.Connection) -> dict[str, dict]:
    return {
        slug: {"name_en": g["name_en"], "name_fr": g["name_fr"], "emoji": g["emoji"], "category": g["category"]}
        for slug, g in groups(conn).items()
    }


def group_info(row: dict) -> GroupInfo:
    return GroupInfo(
        slug=row["slug"],
        unit=row["unit"],
        animal=row["animal"],
        allergens=tuple(row["allergens"]),
        traces=tuple(row["traces"]),
        kcal=row["kcal"],
        carbs_g=row["carbs_g"],
        sugars_g=row["sugars_g"],
        fibre_g=row["fibre_g"],
        protein_g=row["protein_g"],
    )


def group_infos(conn: psycopg.Connection) -> dict[str, GroupInfo]:
    return {slug: group_info(g) for slug, g in groups(conn).items()}


def user_filters(user: dict) -> tuple[list[str], list[str], list[str]]:
    return list(user["allergies"]), list(user["diets"]), list(user["never_groups"])


def store_price_json(sp: StorePrice, store: dict, product: dict) -> dict:
    unit_cents, unit_label = pricing.unit_price(sp.price_cents, product["size_value"], product["size_unit"])
    return {
        "store_id": sp.store_id,
        "store_name": store["name"],
        "store_color": store["color"],
        "price_cents": sp.price_cents,
        "regular_cents": sp.regular_cents,
        "savings_cents": sp.savings_cents,
        "kind": sp.kind,
        "valid_until": sp.valid_until.isoformat() if sp.valid_until else None,
        "unit_price_cents": unit_cents,
        "unit_label": unit_label,
        "report_count": sp.report_count,
        "last_seen": sp.last_seen.isoformat(),
        "sources": list(sp.sources),
        "confidence": sp.confidence,
        "stale": sp.stale,
    }


def product_summary(product: dict, prices: list[StorePrice], store_map: dict[int, dict]) -> dict:
    best = prices[0] if prices else None
    return {
        "id": product["id"],
        "slug": product["slug"],
        "group_slug": product["group_slug"],
        "name_en": product["name_en"],
        "name_fr": product["name_fr"],
        "brand": product["brand"],
        "category": product["category"],
        "emoji": product["emoji"],
        "size_value": product["size_value"],
        "size_unit": product["size_unit"],
        "store_brand": product["store_brand_of"] is not None,
        "store_count": len(prices),
        "best": store_price_json(best, store_map[best.store_id], product) if best else None,
    }

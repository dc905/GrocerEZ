"""Home (with the profile in its corner) and the shopping List."""

from __future__ import annotations

import psycopg
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field

from .. import pricing, services, taste
from ..db import get_conn
from .chef import get_weights, require_user

router = APIRouter(tags=["users"])


# --------------------------------------------------------------------------
# Profile
# --------------------------------------------------------------------------


def profile_json(conn: psycopg.Connection, user: dict) -> dict:
    contributions = conn.execute("SELECT count(*) AS n FROM price_reports WHERE user_id=%s", (user["id"],)).fetchone()[
        "n"
    ]
    swipes = conn.execute(
        "SELECT count(*) FILTER (WHERE liked) AS liked, count(*) AS total FROM swipes WHERE user_id=%s", (user["id"],)
    ).fetchone()
    return {
        **user,
        "contributions": contributions,
        "swipes": swipes,
        "taste": taste.summary(get_weights(conn, user["id"])),
    }


@router.get("/users/{user_id}")
def get_profile(user_id: int, conn: psycopg.Connection = Depends(get_conn)) -> dict:
    return profile_json(conn, require_user(conn, user_id))


class ProfilePatch(BaseModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=60)
    lang: str | None = Field(default=None, pattern="^(fr|en)$")
    neighbourhood: str | None = None
    diet_tags: list[str] | None = None
    favourite_store_ids: list[int] | None = None


@router.patch("/users/{user_id}")
def update_profile(user_id: int, body: ProfilePatch, conn: psycopg.Connection = Depends(get_conn)) -> dict:
    require_user(conn, user_id)
    changes = body.model_dump(exclude_none=True)
    if "diet_tags" in changes:
        unknown = set(changes["diet_tags"]) - set(taste.DIET_REQUIREMENTS)
        if unknown:
            raise HTTPException(422, f"Unknown diet tags: {sorted(unknown)}")
    for column, value in changes.items():  # column names come from the model, not the user
        conn.execute(f"UPDATE users SET {column} = %s WHERE id = %s", (value, user_id))
    conn.commit()
    return profile_json(conn, require_user(conn, user_id))


# --------------------------------------------------------------------------
# Shopping list
# --------------------------------------------------------------------------


def list_items(conn: psycopg.Connection, user_id: int) -> list[dict]:
    return conn.execute(
        """SELECT li.*, r.title_en AS recipe_title_en, r.title_fr AS recipe_title_fr
           FROM shopping_list_items li LEFT JOIN recipes r ON r.id = li.recipe_id
           WHERE li.user_id=%s ORDER BY li.checked, li.id""",
        (user_id,),
    ).fetchall()


def build_list(conn: psycopg.Connection, user_id: int) -> dict:
    store_map = services.stores(conn)
    offers, _ = services.group_offers(conn)
    cheapest = services.cheapest_by_group(offers)
    names = services.group_names(conn)
    items = list_items(conn, user_id)
    open_items = {i["group_slug"]: i["quantity"] for i in items if not i["checked"]}
    plan = pricing.plan_list(
        open_items, {g: {s: o.price_cents for s, o in cheapest.get(g, {}).items()} for g in open_items}
    )

    def store_ref(sid: int, total: int) -> dict:
        return {"store_id": sid, "store_name": store_map[sid]["name"], "total_cents": total}

    def plan_offer(group: str) -> dict | None:
        if plan.recommend_pair:
            sid = plan.pair_assignment.get(group)
        else:
            sid = plan.best_store[0] if plan.best_store else None
        offer = cheapest.get(group, {}).get(sid) if sid is not None else None
        if offer is None:
            return None
        return {
            "store_id": offer.store_id,
            "store_name": store_map[offer.store_id]["name"],
            "price_cents": offer.price_cents,
            "on_sale": offer.kind == "sale",
        }

    out_items = []
    for i in items:
        per_store = cheapest.get(i["group_slug"], {})
        best = min(per_store.values(), key=lambda o: o.price_cents) if per_store else None
        out_items.append(
            {
                "id": i["id"],
                "group_slug": i["group_slug"],
                **names.get(i["group_slug"], {"name_en": i["group_slug"], "name_fr": i["group_slug"], "emoji": "🛒"}),
                "quantity": i["quantity"],
                "checked": i["checked"],
                "recipe_title_en": i["recipe_title_en"],
                "recipe_title_fr": i["recipe_title_fr"],
                "best": {
                    "store_id": best.store_id,
                    "store_name": store_map[best.store_id]["name"],
                    "price_cents": best.price_cents,
                    "product_id": best.product_id,
                    "on_sale": best.kind == "sale",
                }
                if best
                else None,
                # Where to buy it if you follow the plan (one store, or the recommended pair).
                "plan_store": plan_offer(i["group_slug"]),
            }
        )
    return {
        "items": out_items,
        "plan": {
            "best_store": store_ref(*plan.best_store) if plan.best_store else None,
            "best_pair": {
                "stores": [
                    store_ref(plan.best_pair[0], 0)["store_name"],
                    store_ref(plan.best_pair[1], 0)["store_name"],
                ],
                "store_ids": [plan.best_pair[0], plan.best_pair[1]],
                "total_cents": plan.best_pair[2],
            }
            if plan.best_pair
            else None,
            "pair_savings_cents": plan.pair_savings_cents,
            "recommend_pair": plan.recommend_pair,
            "min_savings_for_second_stop_cents": pricing.SECOND_STOP_MIN_SAVINGS_CENTS,
            "single_store_totals": sorted(
                (store_ref(s, t) for s, t in plan.single_store.items()), key=lambda x: x["total_cents"]
            ),
            "missing_everywhere": plan.missing_everywhere,
        },
    }


@router.get("/users/{user_id}/list")
def get_list(user_id: int, conn: psycopg.Connection = Depends(get_conn)) -> dict:
    require_user(conn, user_id)
    return build_list(conn, user_id)


class ListItemIn(BaseModel):
    group_slug: str
    quantity: int = Field(default=1, gt=0, le=99)


@router.post("/users/{user_id}/list", status_code=201)
def add_list_item(user_id: int, body: ListItemIn, conn: psycopg.Connection = Depends(get_conn)) -> dict:
    require_user(conn, user_id)
    if body.group_slug not in services.group_names(conn):
        raise HTTPException(422, "Unknown item")
    conn.execute(
        """INSERT INTO shopping_list_items (user_id, group_slug, quantity) VALUES (%s,%s,%s)
           ON CONFLICT (user_id, group_slug)
           DO UPDATE SET quantity = shopping_list_items.quantity + EXCLUDED.quantity, checked = false""",
        (user_id, body.group_slug, body.quantity),
    )
    conn.commit()
    return build_list(conn, user_id)


class ListItemPatch(BaseModel):
    quantity: int | None = Field(default=None, gt=0, le=99)
    checked: bool | None = None


@router.patch("/users/{user_id}/list/{item_id}")
def update_list_item(
    user_id: int, item_id: int, body: ListItemPatch, conn: psycopg.Connection = Depends(get_conn)
) -> dict:
    row = conn.execute(
        """UPDATE shopping_list_items SET quantity = COALESCE(%s, quantity), checked = COALESCE(%s, checked)
           WHERE id=%s AND user_id=%s RETURNING id""",
        (body.quantity, body.checked, item_id, user_id),
    ).fetchone()
    if not row:
        raise HTTPException(404, "Item not found")
    conn.commit()
    return build_list(conn, user_id)


@router.delete("/users/{user_id}/list/{item_id}", status_code=204)
def delete_list_item(user_id: int, item_id: int, conn: psycopg.Connection = Depends(get_conn)) -> Response:
    conn.execute("DELETE FROM shopping_list_items WHERE id=%s AND user_id=%s", (item_id, user_id))
    conn.commit()
    return Response(status_code=204)


# --------------------------------------------------------------------------
# Home
# --------------------------------------------------------------------------


@router.get("/users/{user_id}/home")
def home(user_id: int, conn: psycopg.Connection = Depends(get_conn)) -> dict:
    """Deals on YOUR items first (list + this week's meals), then popular deals."""
    user = require_user(conn, user_id)
    store_map = services.stores(conn)
    prods = {p["id"]: p for p in services.products(conn)}
    prices = services.current_prices(conn)

    my_groups = {i["group_slug"] for i in list_items(conn, user_id)}
    my_groups |= {
        r["group_slug"]
        for r in conn.execute(
            """SELECT ri.group_slug FROM swipes s JOIN recipe_ingredients ri ON ri.recipe_id = s.recipe_id
               WHERE s.user_id=%s AND s.liked AND NOT ri.pantry AND s.created_at >= now() - interval '7 days'""",
            (user_id,),
        )
    }

    deals = []
    for pid, sps in prices.items():
        p = prods[pid]
        for sp in sps:
            if sp.kind == "sale" and sp.savings_cents > 0:
                deals.append(
                    {
                        "product": services.product_summary(p, sps, store_map),
                        "deal": services.store_price_json(sp, store_map[sp.store_id], p),
                        "yours": p["group_slug"] in my_groups,
                        "savings_pct": round(100 * sp.savings_cents / sp.regular_cents) if sp.regular_cents else 0,
                    }
                )
    deals.sort(key=lambda d: (not d["yours"], -d["savings_pct"]))

    lst = build_list(conn, user_id)
    return {
        "user": {"id": user["id"], "display_name": user["display_name"], "lang": user["lang"]},
        "deals": deals[:12],
        "basket": lst["plan"],
        "list_count": len([i for i in lst["items"] if not i["checked"]]),
        "stats": {
            "products_tracked": len(prods),
            "price_reports_30d": conn.execute(
                "SELECT count(*) AS n FROM price_reports WHERE observed_at >= now() - interval '30 days'"
            ).fetchone()["n"],
        },
    }

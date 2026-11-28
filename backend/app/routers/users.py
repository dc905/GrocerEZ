"""Home (with the profile in its corner) and the shopping List."""

from __future__ import annotations

import psycopg
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field

from .. import auth, dietary, household, pricing, services
from ..db import get_conn
from .chef import get_weights, require_user, taste_json

router = APIRouter(tags=["users"], dependencies=[Depends(auth.require_owner)])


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
    names = services.group_names(conn)
    return {
        **{k: v for k, v in user.items() if k != "password_hash"},  # never send the hash
        "contributions": contributions,
        "swipes": swipes,
        "taste": taste_json(conn, get_weights(conn, user["id"])),
        "never_names": {g: names[g] for g in user["never_groups"] if g in names},
        "options": {
            "allergies": list(dietary.ALLERGENS),
            "diets": list(dietary.DIETS),
            "member_kinds": list(household.KINDS),
        },
        "portions": household.portions(user.get("household", [])),
        "cook_servings": household.servings_to_cook(user.get("household", [])),
        "thresholds": {"low_carb_max_g": dietary.LOW_CARB_MAX_G, "low_sugar_max_g": dietary.LOW_SUGAR_MAX_G},
    }


@router.get("/users/{user_id}")
def get_profile(user_id: int, conn: psycopg.Connection = Depends(get_conn)) -> dict:
    return profile_json(conn, require_user(conn, user_id))


class ProfilePatch(BaseModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=60)
    lang: str | None = Field(default=None, pattern="^(fr|en)$")
    neighbourhood: str | None = None
    allergies: list[str] | None = None
    diets: list[str] | None = None
    never_groups: list[str] | None = None
    favourite_store_ids: list[int] | None = None
    meals_per_week: int | None = Field(default=None, ge=1, le=21)


@router.patch("/users/{user_id}")
def update_profile(user_id: int, body: ProfilePatch, conn: psycopg.Connection = Depends(get_conn)) -> dict:
    require_user(conn, user_id)
    changes = body.model_dump(exclude_none=True)
    allowed = {
        "allergies": set(dietary.ALLERGENS),
        "diets": set(dietary.DIETS),
        "never_groups": set(services.groups(conn)),
    }
    for field, valid in allowed.items():
        if field in changes:
            unknown = set(changes[field]) - valid
            if unknown:
                raise HTTPException(422, f"Unknown {field}: {sorted(unknown)}")
            changes[field] = sorted(set(changes[field]))
    if "never_groups" in changes:  # keep the Chef swipe history in sync
        conn.execute(
            "DELETE FROM ingredient_swipes WHERE user_id=%s AND verdict='never' AND NOT (group_slug = ANY(%s))",
            (user_id, changes["never_groups"]),
        )
    for column, value in changes.items():  # column names come from the model, not the user
        conn.execute(f"UPDATE users SET {column} = %s WHERE id = %s", (value, user_id))
    conn.commit()
    return profile_json(conn, require_user(conn, user_id))


# --------------------------------------------------------------------------
# Household
# --------------------------------------------------------------------------


class MemberIn(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    kind: str = Field(default="adult", pattern="^(adult|teen|child)$")
    allergies: list[str] = []
    diets: list[str] = []


def _check_member(body: MemberIn) -> tuple[list[str], list[str]]:
    for field, valid, values in (
        ("allergies", dietary.ALLERGENS, body.allergies),
        ("diets", dietary.DIETS, body.diets),
    ):
        unknown = set(values) - set(valid)
        if unknown:
            raise HTTPException(422, f"Unknown {field}: {sorted(unknown)}")
    return sorted(set(body.allergies)), sorted(set(body.diets))


@router.post("/users/{user_id}/household", status_code=201)
def add_member(user_id: int, body: MemberIn, conn: psycopg.Connection = Depends(get_conn)) -> dict:
    user = require_user(conn, user_id)
    if len(user["household"]) >= household.MAX_MEMBERS:
        raise HTTPException(422, "Household is full")
    allergies, diets = _check_member(body)
    conn.execute(
        "INSERT INTO household_members (user_id, name, kind, allergies, diets) VALUES (%s,%s,%s,%s,%s)",
        (user_id, body.name.strip(), body.kind, allergies, diets),
    )
    conn.commit()
    return profile_json(conn, require_user(conn, user_id))


@router.put("/users/{user_id}/household/{member_id}")
def update_member(user_id: int, member_id: int, body: MemberIn, conn: psycopg.Connection = Depends(get_conn)) -> dict:
    allergies, diets = _check_member(body)
    row = conn.execute(
        """UPDATE household_members SET name=%s, kind=%s, allergies=%s, diets=%s
           WHERE id=%s AND user_id=%s RETURNING id""",
        (body.name.strip(), body.kind, allergies, diets, member_id, user_id),
    ).fetchone()
    if not row:
        raise HTTPException(404, "Member not found")
    conn.commit()
    return profile_json(conn, require_user(conn, user_id))


@router.delete("/users/{user_id}/household/{member_id}")
def delete_member(user_id: int, member_id: int, conn: psycopg.Connection = Depends(get_conn)) -> dict:
    conn.execute("DELETE FROM household_members WHERE id=%s AND user_id=%s", (member_id, user_id))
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
    before = conn.execute("SELECT * FROM shopping_list_items WHERE id=%s AND user_id=%s", (item_id, user_id)).fetchone()
    if not before:
        raise HTTPException(404, "Item not found")
    plan_store = None
    if body.checked and not before["checked"]:
        # Where the plan sent you, computed BEFORE the item leaves the open list.
        plan_store = next((i["plan_store"] for i in build_list(conn, user_id)["items"] if i["id"] == item_id), None)
    row = conn.execute(
        """UPDATE shopping_list_items SET quantity = COALESCE(%s, quantity), checked = COALESCE(%s, checked)
           WHERE id=%s AND user_id=%s RETURNING *""",
        (body.quantity, body.checked, item_id, user_id),
    ).fetchone()
    if body.checked and not before["checked"]:
        record_purchase(conn, user_id, row, plan_store)
    elif body.checked is False and before["checked"]:
        conn.execute("DELETE FROM purchases WHERE list_item_id=%s", (item_id,))
    conn.commit()
    return build_list(conn, user_id)


def record_purchase(conn: psycopg.Connection, user_id: int, item: dict, plan_store: dict | None) -> None:
    """Checking an item off = "I bought it where GrocerEZ said". Savings are
    measured against the average price across stores (see pricing.reference_price)."""
    offers, _ = services.group_offers(conn)
    per_store = services.cheapest_by_group(offers).get(item["group_slug"], {})
    reference = pricing.reference_price([o.price_cents for o in per_store.values()])
    if plan_store is None or reference is None:
        return  # no price known: nothing to measure
    conn.execute(
        """INSERT INTO purchases (user_id, list_item_id, group_slug, store_id, quantity, paid_cents, reference_cents,
               source) VALUES (%s,%s,%s,%s,%s,%s,%s,'list')
           ON CONFLICT (list_item_id) DO NOTHING""",
        (
            user_id,
            item["id"],
            item["group_slug"],
            plan_store["store_id"],
            item["quantity"],
            plan_store["price_cents"],
            reference,
        ),
    )


def savings_json(conn: psycopg.Connection, user_id: int) -> dict:
    rows = conn.execute(
        "SELECT paid_cents, reference_cents, quantity, purchased_at FROM purchases WHERE user_id=%s", (user_id,)
    ).fetchall()
    now = services.now_utc()
    month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)

    def total(rs: list[dict]) -> int:
        return sum(pricing.purchase_savings(r["paid_cents"], r["reference_cents"], r["quantity"]) for r in rs)

    return {
        "total_cents": total(rows),
        "month_cents": total([r for r in rows if r["purchased_at"] >= month_start]),
        "purchases": len(rows),
        "since": min((r["purchased_at"] for r in rows), default=None),
    }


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

    infos = services.group_infos(conn)
    allergies, diets, never = services.user_filters(user)
    deals = []
    for pid, sps in prices.items():
        p = prods[pid]
        info = services.product_info(p, infos)
        if info is None and (allergies or diets):
            continue  # unknown ingredients: don't advertise it to someone with allergies or a diet
        if dietary.group_blocked_reasons(info, allergies, diets, never):
            continue  # never advertise something you can't or won't eat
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
        "savings": savings_json(conn, user_id),
        "basket": lst["plan"],
        "list_count": len([i for i in lst["items"] if not i["checked"]]),
        "stats": {
            "products_tracked": len(prods),
            "price_reports_30d": conn.execute(
                "SELECT count(*) AS n FROM price_reports WHERE observed_at >= now() - interval '30 days'"
            ).fetchone()["n"],
        },
    }

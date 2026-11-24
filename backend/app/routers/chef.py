"""Chef: swipe on meals, see what each one costs, send ingredients to the list."""

from __future__ import annotations

from datetime import timedelta

import psycopg
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from .. import pricing, services, taste
from ..db import get_conn
from ..pricing import Ingredient

router = APIRouter(tags=["chef"])

# Only suggest meals where we actually know most ingredient prices.
MIN_COVERAGE = 0.8


def load_recipes(conn: psycopg.Connection, ids: list[int] | None = None) -> list[dict]:
    sql = "SELECT * FROM recipes"
    params: tuple = ()
    if ids is not None:
        sql += " WHERE id = ANY(%s)"
        params = (ids,)
    recipes = conn.execute(sql + " ORDER BY id", params).fetchall()
    ings = conn.execute("SELECT * FROM recipe_ingredients ORDER BY recipe_id, group_slug").fetchall()
    by_recipe: dict[int, list[dict]] = {}
    for i in ings:
        by_recipe.setdefault(i["recipe_id"], []).append(i)
    for r in recipes:
        r["ingredients"] = by_recipe.get(r["id"], [])
    return recipes


def recipe_cost(recipe: dict, offers: dict) -> pricing.RecipeCost:
    ingredients = [Ingredient(i["group_slug"], float(i["quantity"]), i["pantry"]) for i in recipe["ingredients"]]
    return pricing.cost_recipe(ingredients, offers, recipe["servings"])


def recipe_card(recipe: dict, cost: pricing.RecipeCost, store_map: dict) -> dict:
    best = cost.best_single_store
    return {
        "id": recipe["id"],
        "slug": recipe["slug"],
        "title_en": recipe["title_en"],
        "title_fr": recipe["title_fr"],
        "emoji": recipe["emoji"],
        "minutes": recipe["minutes"],
        "servings": recipe["servings"],
        "tags": recipe["tags"],
        "cost_to_buy_cents": cost.cost_to_buy_cents,
        "cost_per_serving_cents": cost.cost_per_serving_cents,
        "coverage": round(cost.coverage, 2),
        "best_store": {"store_id": best[0], "store_name": store_map[best[0]]["name"], "total_cents": best[1]}
        if best
        else None,
        "ingredient_count": len([i for i in recipe["ingredients"] if not i["pantry"]]),
    }


def get_weights(conn: psycopg.Connection, user_id: int) -> dict[str, float]:
    return {
        r["tag"]: r["weight"] for r in conn.execute("SELECT tag, weight FROM user_taste WHERE user_id=%s", (user_id,))
    }


def require_user(conn: psycopg.Connection, user_id: int) -> dict:
    user = conn.execute("SELECT * FROM users WHERE id=%s", (user_id,)).fetchone()
    if not user:
        raise HTTPException(404, "User not found")
    return user


@router.get("/users/{user_id}/chef/deck")
def deck(user_id: int, limit: int = 10, conn: psycopg.Connection = Depends(get_conn)) -> list[dict]:
    user = require_user(conn, user_id)
    store_map = services.stores(conn)
    offers, _ = services.group_offers(conn)
    recipes = {r["id"]: r for r in load_recipes(conn)}
    swiped = {r["recipe_id"] for r in conn.execute("SELECT recipe_id FROM swipes WHERE user_id=%s", (user_id,))}
    order = taste.rank(
        [taste.RecipeTags(r["id"], tuple(r["tags"])) for r in recipes.values()],
        get_weights(conn, user_id),
        swiped,
        user["diet_tags"],
    )
    cards = []
    for rid in order:
        cost = recipe_cost(recipes[rid], offers)
        if cost.coverage >= MIN_COVERAGE:
            cards.append(recipe_card(recipes[rid], cost, store_map))
        if len(cards) >= limit:
            break
    return cards


class SwipeIn(BaseModel):
    recipe_id: int
    liked: bool


@router.post("/users/{user_id}/chef/swipe")
def swipe(user_id: int, body: SwipeIn, conn: psycopg.Connection = Depends(get_conn)) -> dict:
    require_user(conn, user_id)
    recipe = conn.execute("SELECT tags FROM recipes WHERE id=%s", (body.recipe_id,)).fetchone()
    if not recipe:
        raise HTTPException(404, "Recipe not found")
    tags = tuple(recipe["tags"])
    weights = get_weights(conn, user_id)
    previous = conn.execute(
        "SELECT liked FROM swipes WHERE user_id=%s AND recipe_id=%s", (user_id, body.recipe_id)
    ).fetchone()
    if previous is not None:  # changing your mind undoes the old swipe first
        weights = taste.update_weights(weights, tags, not previous["liked"])
    weights = taste.update_weights(weights, tags, body.liked)
    for tag, w in weights.items():
        conn.execute(
            """INSERT INTO user_taste (user_id, tag, weight) VALUES (%s,%s,%s)
               ON CONFLICT (user_id, tag) DO UPDATE SET weight = EXCLUDED.weight""",
            (user_id, tag, w),
        )
    conn.execute(
        """INSERT INTO swipes (user_id, recipe_id, liked) VALUES (%s,%s,%s)
           ON CONFLICT (user_id, recipe_id) DO UPDATE SET liked = EXCLUDED.liked, created_at = now()""",
        (user_id, body.recipe_id, body.liked),
    )
    conn.commit()
    return taste.summary(weights)


@router.post("/users/{user_id}/chef/reset")
def reset(user_id: int, conn: psycopg.Connection = Depends(get_conn)) -> dict:
    require_user(conn, user_id)
    conn.execute("DELETE FROM swipes WHERE user_id=%s", (user_id,))
    conn.execute("DELETE FROM user_taste WHERE user_id=%s", (user_id,))
    conn.commit()
    return {"ok": True}


@router.get("/users/{user_id}/chef/plan")
def week_plan(user_id: int, conn: psycopg.Connection = Depends(get_conn)) -> dict:
    """Meals liked in the last 7 days = this week's plan."""
    require_user(conn, user_id)
    since = services.now_utc() - timedelta(days=7)
    ids = [
        r["recipe_id"]
        for r in conn.execute(
            "SELECT recipe_id FROM swipes WHERE user_id=%s AND liked AND created_at >= %s ORDER BY created_at",
            (user_id, since),
        )
    ]
    store_map = services.stores(conn)
    offers, _ = services.group_offers(conn)
    recipes = {r["id"]: r for r in load_recipes(conn, ids)}
    cards = [recipe_card(recipes[i], recipe_cost(recipes[i], offers), store_map) for i in ids if i in recipes]
    return {
        "meals": cards,
        "total_to_buy_cents": sum(c["cost_to_buy_cents"] for c in cards),
        "taste": taste.summary(get_weights(conn, user_id)),
    }


@router.delete("/users/{user_id}/chef/plan/{recipe_id}", status_code=204)
def remove_from_plan(user_id: int, recipe_id: int, conn: psycopg.Connection = Depends(get_conn)) -> None:
    conn.execute("DELETE FROM swipes WHERE user_id=%s AND recipe_id=%s", (user_id, recipe_id))
    conn.commit()


@router.get("/recipes/{recipe_id}")
def recipe_detail(recipe_id: int, conn: psycopg.Connection = Depends(get_conn)) -> dict:
    found = load_recipes(conn, [recipe_id])
    if not found:
        raise HTTPException(404, "Recipe not found")
    recipe = found[0]
    store_map = services.stores(conn)
    offers, prods = services.group_offers(conn)
    names = services.group_names(conn)
    cost = recipe_cost(recipe, offers)
    lines = []
    for line in cost.lines:
        o = line.offer
        lines.append(
            {
                "group_slug": line.group_slug,
                "name_en": names.get(line.group_slug, {}).get("name_en", line.group_slug),
                "name_fr": names.get(line.group_slug, {}).get("name_fr", line.group_slug),
                "emoji": names.get(line.group_slug, {}).get("emoji", "🛒"),
                "quantity": line.quantity,
                "unit": prods[o.product_id]["size_unit"] if o else None,
                "pantry": line.pantry,
                "product_id": o.product_id if o else None,
                "product_brand": prods[o.product_id]["brand"] if o else None,
                "product_name_en": prods[o.product_id]["name_en"] if o else None,
                "product_name_fr": prods[o.product_id]["name_fr"] if o else None,
                "store_id": o.store_id if o else None,
                "store_name": store_map[o.store_id]["name"] if o else None,
                "on_sale": o.kind == "sale" if o else False,
                "packs": line.packs,
                "cost_to_buy_cents": line.cost_to_buy_cents,
                "cost_used_cents": line.cost_used_cents,
            }
        )
    return {
        **recipe_card(recipe, cost, store_map),
        "steps_en": recipe["steps_en"],
        "steps_fr": recipe["steps_fr"],
        "lines": lines,
        "store_totals": sorted(
            (
                {"store_id": s, "store_name": store_map[s]["name"], "total_cents": t}
                for s, t in cost.store_totals.items()
            ),
            key=lambda x: x["total_cents"],
        ),
    }


@router.post("/users/{user_id}/chef/plan/{recipe_id}/to-list")
def add_recipe_to_list(user_id: int, recipe_id: int, conn: psycopg.Connection = Depends(get_conn)) -> dict:
    require_user(conn, user_id)
    found = load_recipes(conn, [recipe_id])
    if not found:
        raise HTTPException(404, "Recipe not found")
    offers, _ = services.group_offers(conn)
    cost = recipe_cost(found[0], offers)
    added = 0
    for line in cost.lines:
        if line.pantry:
            continue
        conn.execute(
            """INSERT INTO shopping_list_items (user_id, group_slug, quantity, recipe_id) VALUES (%s,%s,%s,%s)
               ON CONFLICT (user_id, group_slug)
               DO UPDATE SET quantity = GREATEST(shopping_list_items.quantity, EXCLUDED.quantity), checked = false""",
            (user_id, line.group_slug, max(1, line.packs), recipe_id),
        )
        added += 1
    conn.commit()
    return {"added": added}

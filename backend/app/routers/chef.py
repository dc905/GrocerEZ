"""Chef: swipe on meals, see what each one costs, send ingredients to the list."""

from __future__ import annotations

from datetime import timedelta
from typing import Literal

import psycopg
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from .. import auth, dietary, household, llm, picks, pricing, services, taste
from ..db import get_conn
from ..pricing import Ingredient

router = APIRouter(tags=["chef"], dependencies=[Depends(auth.require_owner)])

# Below this share of known ingredient prices, the app shows "prices incomplete"
# instead of a total (early on, with real data, many meals are like that).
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


def recipe_cost(recipe: dict, offers: dict, servings: int | None = None) -> pricing.RecipeCost:
    """Cost for `servings` people (the household), scaled from the recipe's own servings.
    Pantry items (salt, oil...) are scaled too but never bought."""
    target = servings or recipe["servings"]
    factor = target / recipe["servings"]
    ingredients = [
        Ingredient(i["group_slug"], float(i["quantity"]) * factor, i["pantry"]) for i in recipe["ingredients"]
    ]
    return pricing.cost_recipe(ingredients, offers, target)


def nutrition_inputs(recipe: dict) -> list[tuple[str, float]]:
    return [(i["group_slug"], float(i["quantity"])) for i in recipe["ingredients"]]


def recipe_profile(recipe: dict, infos: dict[str, dietary.GroupInfo]) -> dietary.RecipeProfile:
    return dietary.recipe_profile(nutrition_inputs(recipe), infos, recipe["servings"])


def taste_tags(recipe: dict) -> tuple[str, ...]:
    """Style tags + one ing:<group> tag per ingredient you'd buy."""
    return tuple(recipe["tags"]) + tuple(f"ing:{i['group_slug']}" for i in recipe["ingredients"] if not i["pantry"])


def blocked_for(recipe: dict, prof: dietary.RecipeProfile, user: dict | None) -> list[str]:
    if user is None:
        return []
    allergies, diets, never = services.user_filters(user)
    groups = {i["group_slug"] for i in recipe["ingredients"]}
    return dietary.blocked_reasons(prof.allergens, prof.traces, prof.diets, groups, allergies, diets, never)


def recipe_card(
    recipe: dict,
    cost: pricing.RecipeCost,
    store_map: dict,
    prof: dietary.RecipeProfile,
    user: dict | None = None,
) -> dict:
    best = cost.best_single_store
    return {
        "id": recipe["id"],
        "slug": recipe["slug"],
        "title_en": recipe["title_en"],
        "title_fr": recipe["title_fr"],
        "emoji": recipe["emoji"],
        "minutes": recipe["minutes"],
        "servings": recipe["servings"],
        "cook_servings": cost.servings,  # scaled to the household
        # Diet tags are computed from the ingredients, not hand-written.
        "tags": list(recipe["tags"]) + [f"diet:{d}" for d in sorted(prof.diets)],
        "diets": sorted(prof.diets),
        "allergens": sorted(prof.allergens),
        "traces": sorted(prof.traces),
        "nutrition_per_serving": prof.per_serving.rounded(),
        "blocked_reasons": blocked_for(recipe, prof, user),
        "cost_to_buy_cents": cost.cost_to_buy_cents,
        "cost_per_serving_cents": cost.cost_per_serving_cents,
        "coverage": round(cost.coverage, 2),
        "price_complete": cost.coverage >= MIN_COVERAGE,
        "best_store": {"store_id": best[0], "store_name": store_map[best[0]]["name"], "total_cents": best[1]}
        if best
        else None,
        "ingredient_count": len([i for i in recipe["ingredients"] if not i["pantry"]]),
    }


def get_weights(conn: psycopg.Connection, user_id: int) -> dict[str, float]:
    return {
        r["tag"]: r["weight"] for r in conn.execute("SELECT tag, weight FROM user_taste WHERE user_id=%s", (user_id,))
    }


def save_weights(conn: psycopg.Connection, user_id: int, weights: dict[str, float]) -> None:
    for tag, w in weights.items():
        conn.execute(
            """INSERT INTO user_taste (user_id, tag, weight) VALUES (%s,%s,%s)
               ON CONFLICT (user_id, tag) DO UPDATE SET weight = EXCLUDED.weight""",
            (user_id, tag, w),
        )


def taste_json(conn: psycopg.Connection, weights: dict[str, float]) -> dict:
    """Likes / dislikes, with display names for ingredient tags."""
    summary = taste.summary(weights)
    names = services.group_names(conn)
    slugs = {t[4:] for t in summary["likes"] + summary["dislikes"] if taste.is_ingredient_tag(t)}
    return {**summary, "names": {s: names[s] for s in slugs if s in names}}


def require_user(conn: psycopg.Connection, user_id: int) -> dict:
    user = conn.execute("SELECT * FROM users WHERE id=%s", (user_id,)).fetchone()
    if not user:
        raise HTTPException(404, "User not found")
    return services.load_household(conn, user)


@router.get("/users/{user_id}/chef/deck")
def deck(user_id: int, limit: int = 10, conn: psycopg.Connection = Depends(get_conn)) -> list[dict]:
    """Meal cards ranked by taste, with ingredient cards mixed in.
    Meals that break an allergy, a diet or a "never" ingredient are never shown."""
    user = require_user(conn, user_id)
    allergies, diets, never = services.user_filters(user)
    store_map = services.stores(conn)
    offers, _ = services.group_offers(conn)
    infos = services.group_infos(conn)
    group_rows = services.groups(conn)
    recipes = {r["id"]: r for r in load_recipes(conn)}
    profiles = {rid: recipe_profile(r, infos) for rid, r in recipes.items()}
    servings = services.cook_servings(user)
    costs = {rid: recipe_cost(r, offers, servings) for rid, r in recipes.items()}

    hidden = {r["recipe_id"] for r in conn.execute("SELECT recipe_id FROM swipes WHERE user_id=%s", (user_id,))}
    hidden |= {rid for rid in recipes if blocked_for(recipes[rid], profiles[rid], user)}
    weights = get_weights(conn, user_id)
    meal_ids = taste.rank([taste.RecipeTags(r["id"], taste_tags(r)) for r in recipes.values()], weights, hidden)

    # Ingredient cards: most useful first (used by the most recipes), skipping
    # ones already answered or that the user can't eat anyway.
    answered = {
        r["group_slug"] for r in conn.execute("SELECT group_slug FROM ingredient_swipes WHERE user_id=%s", (user_id,))
    }
    usage: dict[str, int] = {}
    for r in recipes.values():
        for i in r["ingredients"]:
            if not i["pantry"]:
                usage[i["group_slug"]] = usage.get(i["group_slug"], 0) + 1
    candidates = [
        slug
        for slug, row in group_rows.items()
        if row["swipeable"]
        and slug not in answered
        and not dietary.group_blocked_reasons(infos[slug], allergies, diets, never)
    ]
    candidates.sort(key=lambda g: (-usage.get(g, 0), g))

    out = []
    for kind, ref in taste.build_deck(meal_ids, candidates, len(answered), limit):
        if kind == "meal":
            rid = int(ref)
            out.append(
                {"kind": "meal", "recipe": recipe_card(recipes[rid], costs[rid], store_map, profiles[rid], user)}
            )
        else:
            row = group_rows[str(ref)]
            out.append(
                {
                    "kind": "ingredient",
                    "ingredient": {
                        "group_slug": row["slug"],
                        "name_en": row["name_en"],
                        "name_fr": row["name_fr"],
                        "emoji": row["emoji"],
                        "recipe_count": usage.get(row["slug"], 0),
                    },
                }
            )
    return out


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
    save_weights(conn, user_id, weights)
    conn.execute(
        """INSERT INTO swipes (user_id, recipe_id, liked) VALUES (%s,%s,%s)
           ON CONFLICT (user_id, recipe_id) DO UPDATE SET liked = EXCLUDED.liked, created_at = now()""",
        (user_id, body.recipe_id, body.liked),
    )
    conn.commit()
    return taste_json(conn, weights)


class IngredientSwipeIn(BaseModel):
    group_slug: str
    verdict: Literal["like", "dislike", "never"]


def _undo_ingredient(weights: dict[str, float], slug: str, verdict: str) -> dict[str, float]:
    if verdict == "like":
        return taste.update_ingredient(weights, slug, liked=False)
    if verdict == "dislike":
        return taste.update_ingredient(weights, slug, liked=True)
    return weights  # "never" lives in users.never_groups, handled by the caller


@router.post("/users/{user_id}/chef/ingredient")
def swipe_ingredient(user_id: int, body: IngredientSwipeIn, conn: psycopg.Connection = Depends(get_conn)) -> dict:
    """Right = like, left = dislike, "never" = hard filter (strong dislike or allergy you didn't list)."""
    user = require_user(conn, user_id)
    if body.group_slug not in services.groups(conn):
        raise HTTPException(422, "Unknown ingredient")
    weights = get_weights(conn, user_id)
    previous = conn.execute(
        "SELECT verdict FROM ingredient_swipes WHERE user_id=%s AND group_slug=%s", (user_id, body.group_slug)
    ).fetchone()
    never = [g for g in user["never_groups"] if g != body.group_slug]
    if previous:
        weights = _undo_ingredient(weights, body.group_slug, previous["verdict"])
    if body.verdict == "never":
        never.append(body.group_slug)
    else:
        weights = taste.update_ingredient(weights, body.group_slug, liked=body.verdict == "like")
    conn.execute("UPDATE users SET never_groups=%s WHERE id=%s", (never, user_id))
    save_weights(conn, user_id, weights)
    conn.execute(
        """INSERT INTO ingredient_swipes (user_id, group_slug, verdict) VALUES (%s,%s,%s)
           ON CONFLICT (user_id, group_slug) DO UPDATE SET verdict = EXCLUDED.verdict, created_at = now()""",
        (user_id, body.group_slug, body.verdict),
    )
    conn.commit()
    return taste_json(conn, weights)


@router.post("/users/{user_id}/chef/reset")
def reset(user_id: int, conn: psycopg.Connection = Depends(get_conn)) -> dict:
    """Forget swipes and learned taste. "Never" ingredients are kept: they're
    safety settings, removed one by one from the profile."""
    require_user(conn, user_id)
    conn.execute("DELETE FROM swipes WHERE user_id=%s", (user_id,))
    conn.execute("DELETE FROM user_taste WHERE user_id=%s", (user_id,))
    conn.execute("DELETE FROM ingredient_swipes WHERE user_id=%s AND verdict <> 'never'", (user_id,))
    conn.commit()
    return {"ok": True}


@router.get("/users/{user_id}/chef/plan")
def week_plan(user_id: int, conn: psycopg.Connection = Depends(get_conn)) -> dict:
    """Meals liked in the last 7 days = this week's plan."""
    since = services.now_utc() - timedelta(days=7)
    ids = [
        r["recipe_id"]
        for r in conn.execute(
            "SELECT recipe_id FROM swipes WHERE user_id=%s AND liked AND created_at >= %s ORDER BY created_at",
            (user_id, since),
        )
    ]
    user = require_user(conn, user_id)
    store_map = services.stores(conn)
    offers, _ = services.group_offers(conn)
    infos = services.group_infos(conn)
    recipes = {r["id"]: r for r in load_recipes(conn, ids)}
    servings = services.cook_servings(user)
    cards = [
        recipe_card(
            recipes[i], recipe_cost(recipes[i], offers, servings), store_map, recipe_profile(recipes[i], infos), user
        )
        for i in ids
        if i in recipes
    ]
    return {
        "meals": cards,
        "total_to_buy_cents": sum(c["cost_to_buy_cents"] for c in cards),
        "taste": taste_json(conn, get_weights(conn, user_id)),
        "progress": household.week_progress(len(cards), user["meals_per_week"]),
        "cook_servings": servings,
    }


@router.delete("/users/{user_id}/chef/plan/{recipe_id}", status_code=204)
def remove_from_plan(user_id: int, recipe_id: int, conn: psycopg.Connection = Depends(get_conn)) -> None:
    conn.execute("DELETE FROM swipes WHERE user_id=%s AND recipe_id=%s", (user_id, recipe_id))
    conn.commit()


@router.get("/recipes/{recipe_id}")
def recipe_detail(
    recipe_id: int, viewer: dict = Depends(auth.current_user), conn: psycopg.Connection = Depends(get_conn)
) -> dict:
    """blocked_reasons (allergy / diet warnings) are for the signed-in user."""
    found = load_recipes(conn, [recipe_id])
    if not found:
        raise HTTPException(404, "Recipe not found")
    recipe = found[0]
    store_map = services.stores(conn)
    offers, prods = services.group_offers(conn)
    names = services.group_names(conn)
    infos = services.group_infos(conn)
    user = services.load_household(conn, viewer)
    cost = recipe_cost(recipe, offers, services.cook_servings(user))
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
        **recipe_card(recipe, cost, store_map, recipe_profile(recipe, infos), user),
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
    user = require_user(conn, user_id)
    found = load_recipes(conn, [recipe_id])
    if not found:
        raise HTTPException(404, "Recipe not found")
    offers, _ = services.group_offers(conn)
    cost = recipe_cost(found[0], offers, services.cook_servings(user))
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


# --------------------------------------------------------------------------
# "3 ideas for you"
# --------------------------------------------------------------------------


@router.get("/users/{user_id}/chef/picks")
def chef_picks(user_id: int, q: str = "", conn: psycopg.Connection = Depends(get_conn)) -> dict:
    """3 meals for this week: what you asked for, what's on sale, what's cheap, what you like.

    Blocked meals (allergies, diets, "never") are removed before ranking, so
    neither the rules nor the AI can suggest them. `source` says who chose:
    "ai" (with a sentence from the model) or "rules" (with reason codes)."""
    user = require_user(conn, user_id)
    store_map = services.stores(conn)
    offers, _ = services.group_offers(conn)
    infos = services.group_infos(conn)
    names = services.group_names(conn)
    weights = get_weights(conn, user_id)
    servings = services.cook_servings(user)
    lang = user["lang"]
    planned = {
        r["recipe_id"]
        for r in conn.execute(
            "SELECT recipe_id FROM swipes WHERE user_id=%s AND (NOT liked OR created_at >= now() - interval '7 days')",
            (user_id,),
        )
    }
    recipes = {r["id"]: r for r in load_recipes(conn)}
    cheapest = services.cheapest_by_group(offers)
    candidates: list[picks.Candidate] = []
    cards: dict[int, dict] = {}
    for rid, r in recipes.items():
        prof = recipe_profile(r, infos)
        if rid in planned or blocked_for(r, prof, user):
            continue
        cost = recipe_cost(r, offers, servings)
        on_sale = []
        for i in r["ingredients"]:
            if i["pantry"]:
                continue
            sale = [o for o in cheapest.get(i["group_slug"], {}).values() if o.kind == "sale"]
            if sale:
                best = min(sale, key=lambda o: o.price_cents)
                label = names.get(i["group_slug"], {}).get("name_fr" if lang == "fr" else "name_en", i["group_slug"])
                on_sale.append((label, store_map[best.store_id]["name"]))
        ing_names = tuple(
            n
            for i in r["ingredients"]
            for n in (names.get(i["group_slug"], {}).get(k, "") for k in ("name_fr", "name_en"))
        )
        candidates.append(
            picks.Candidate(
                id=rid,
                title_en=r["title_en"],
                title_fr=r["title_fr"],
                tags=tuple(r["tags"]),
                ingredients=ing_names,
                taste_score=taste.score(taste_tags(r), weights),
                cost_per_serving_cents=cost.cost_per_serving_cents,
                price_complete=cost.coverage >= MIN_COVERAGE,
                on_sale=tuple(on_sale),
                minutes=r["minutes"],
            )
        )
        cards[rid] = recipe_card(r, cost, store_map, prof, user)

    ranked = picks.rule_picks(candidates, q, n=len(candidates))
    chosen = ranked[: picks.PICKS]
    source = "rules"
    provider = llm.get_provider()
    if provider and candidates:
        shortlist_ids = {p.id for p in ranked[: picks.AI_CANDIDATES]}
        shortlist = [c for c in candidates if c.id in shortlist_ids]
        likes = taste.summary(weights)["likes"]
        answer = provider.complete(picks.build_messages(shortlist, q, lang, likes))
        parsed = picks.parse_ai_picks(answer or "", shortlist_ids)
        if parsed:
            by_id = {p.id: p for p in ranked}
            chosen = [picks.Pick(rid, by_id[rid].score, by_id[rid].reasons, reason) for rid, reason in parsed]
            source = "ai"
    return {
        "source": source,
        "provider": provider.name if source == "ai" and provider else None,
        "request": q,
        "picks": [{"recipe": cards[p.id], "reasons": p.reasons, "reason_text": p.reason_text} for p in chosen],
    }

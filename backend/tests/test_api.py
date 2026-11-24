from datetime import date, timedelta

USER = 1


def product_id(client, slug):
    return next(p["id"] for p in client.get("/products").json() if p["slug"] == slug)


def test_health(client):
    assert client.get("/health").json() == {"ok": True}


def test_search_is_accent_and_language_insensitive(client):
    for q in ["oeufs", "œufs", "EGGS", "Burnbrae"]:
        names = {p["slug"] for p in client.get("/products", params={"q": q}).json()}
        assert "burnbrae-eggs-12" in names, q


def test_search_by_category(client):
    produce = client.get("/products", params={"category": "produce"}).json()
    assert produce and all(p["category"] == "produce" for p in produce)


def test_product_page(client):
    pid = product_id(client, "chicken-thighs-1kg")
    d = client.get(f"/products/{pid}").json()
    assert d["product"]["name_fr"].startswith("Hauts de cuisse")
    assert d["label"] in {"good", "normal", "high"}
    rows = d["by_store"]
    assert rows == sorted(rows, key=lambda r: r["price_cents"])
    # Seeded: chicken thighs are on sale at Super C this week.
    assert rows[0]["store_name"] == "Super C" and rows[0]["kind"] == "sale"
    for r in rows:
        assert r["report_count"] >= 1
        assert r["confidence"] in {"high", "medium", "low"}
        assert r["unit_label"] == "100g"
    assert len(d["history"]) == 12
    assert {u["slug"] for u in d["used_in"]} == {"chicken-shawarma-bowl", "roast-chicken-veggies"}


def test_product_page_alternatives_are_same_group_by_unit_price(client):
    d = client.get(f"/products/{product_id(client, 'barilla-spaghetti-900')}").json()
    assert [a["slug"] for a in d["alternatives"]] == ["selection-spaghetti-900"]


def test_product_404(client):
    assert client.get("/products/99999").status_code == 404


def test_reporting_a_price_raises_the_count(client):
    pid = product_id(client, "lemon")
    store = client.get(f"/products/{pid}").json()["by_store"][0]
    before = store["report_count"]
    r = client.post(
        f"/products/{pid}/reports",
        json={"store_id": store["store_id"], "price_cents": store["regular_cents"], "user_id": USER},
    )
    assert r.status_code == 201
    if store["kind"] == "regular":
        assert r.json()["report_count"] == before + 1
    assert client.get(f"/users/{USER}").json()["contributions"] == 1


def test_sale_report_needs_end_date(client):
    pid = product_id(client, "lemon")
    r = client.post(f"/products/{pid}/reports", json={"store_id": 1, "price_cents": 50, "kind": "sale"})
    assert r.status_code == 422
    until = (date.today() + timedelta(days=5)).isoformat()
    r = client.post(
        f"/products/{pid}/reports", json={"store_id": 1, "price_cents": 50, "kind": "sale", "valid_until": until}
    )
    assert r.status_code == 201


def meals(deck):
    return [c["recipe"] for c in deck if c["kind"] == "meal"]


def full_meal_deck(client):
    return meals(client.get(f"/users/{USER}/chef/deck", params={"limit": 60}).json())


def reset_user(client):
    client.post(f"/users/{USER}/chef/reset")
    client.patch(f"/users/{USER}", json={"allergies": [], "diets": [], "never_groups": []})


def test_new_user_deck_starts_with_ingredients(client):
    reset_user(client)
    deck = client.get(f"/users/{USER}/chef/deck", params={"limit": 14}).json()
    kinds = [c["kind"] for c in deck]
    assert kinds[:8] == ["ingredient"] * 8  # cold start: learn ingredients first
    assert "meal" in kinds[8:]
    first = deck[0]["ingredient"]
    assert first["name_fr"] and first["recipe_count"] > 0


def test_chef_deck_swipe_plan_and_list(client):
    reset_user(client)
    deck = full_meal_deck(client)
    assert len(deck) == 21
    for card in deck:
        assert card["cost_to_buy_cents"] >= card["cost_per_serving_cents"] > 0
        assert card["coverage"] >= 0.8
        assert card["nutrition_per_serving"]["kcal"] > 0
        assert card["blocked_reasons"] == []
        assert not any(t.startswith("ing:") for t in card["tags"])

    shawarma = next(c for c in deck if c["slug"] == "chicken-shawarma-bowl")
    taste = client.post(f"/users/{USER}/chef/swipe", json={"recipe_id": shawarma["id"], "liked": True}).json()
    assert "cuisine:lebanese" in taste["likes"]
    bolo = next(c for c in deck if c["slug"] == "spaghetti-bolognese")
    taste = client.post(f"/users/{USER}/chef/swipe", json={"recipe_id": bolo["id"], "liked": False}).json()
    assert "cuisine:italian" in taste["dislikes"]

    slugs = [c["slug"] for c in full_meal_deck(client)]
    assert "chicken-shawarma-bowl" not in slugs and "spaghetti-bolognese" not in slugs
    assert full_meal_deck(client)[0]["tags"][0] == "cuisine:lebanese"  # learned taste moves Lebanese up

    plan = client.get(f"/users/{USER}/chef/plan").json()
    assert [m["slug"] for m in plan["meals"]] == ["chicken-shawarma-bowl"]
    assert plan["total_to_buy_cents"] == plan["meals"][0]["cost_to_buy_cents"]

    added = client.post(f"/users/{USER}/chef/plan/{shawarma['id']}/to-list").json()["added"]
    assert added == 7  # olive oil is pantry
    groups = {i["group_slug"] for i in client.get(f"/users/{USER}/list").json()["items"]}
    assert {"chicken-thighs", "cucumber", "yogurt-greek"} <= groups


def test_ingredient_swipes_shape_the_deck(client):
    reset_user(client)
    taste = client.post(f"/users/{USER}/chef/ingredient", json={"group_slug": "lentils", "verdict": "like"}).json()
    assert "ing:lentils" in taste["likes"] and taste["names"]["lentils"]["name_fr"] == "Lentilles"
    client.post(f"/users/{USER}/chef/ingredient", json={"group_slug": "ground-beef", "verdict": "dislike"})
    deck = full_meal_deck(client)
    pos = {c["slug"]: i for i, c in enumerate(deck)}
    assert pos["mujadara"] < pos["chili-con-carne"]
    # ingredient cards already answered don't come back
    ings = [
        c["ingredient"]["group_slug"]
        for c in client.get(f"/users/{USER}/chef/deck", params={"limit": 60}).json()
        if c["kind"] == "ingredient"
    ]
    assert "lentils" not in ings and "ground-beef" not in ings


def test_never_is_a_hard_filter_and_survives_reset(client):
    reset_user(client)
    client.post(f"/users/{USER}/chef/ingredient", json={"group_slug": "tofu", "verdict": "never"})
    assert "tofu-stir-fry" not in {c["slug"] for c in full_meal_deck(client)}
    client.post(f"/users/{USER}/chef/reset")
    profile = client.get(f"/users/{USER}").json()
    assert profile["never_groups"] == ["tofu"] and profile["never_names"]["tofu"]["name_en"] == "Tofu"
    # removing it from the profile brings the recipe back
    client.patch(f"/users/{USER}", json={"never_groups": []})
    assert "tofu-stir-fry" in {c["slug"] for c in full_meal_deck(client)}


def test_changing_your_mind_undoes_the_old_swipe(client):
    reset_user(client)
    rid = full_meal_deck(client)[0]["id"]
    client.post(f"/users/{USER}/chef/swipe", json={"recipe_id": rid, "liked": True})
    taste = client.post(f"/users/{USER}/chef/swipe", json={"recipe_id": rid, "liked": False}).json()
    assert taste["likes"] == [] and len(taste["dislikes"]) > 0


def test_recipe_detail(client):
    reset_user(client)
    rid = next(c["id"] for c in full_meal_deck(client) if c["slug"] == "fattoush")
    d = client.get(f"/recipes/{rid}").json()
    assert d["steps_fr"] and d["steps_en"]
    oil = next(line for line in d["lines"] if line["group_slug"] == "olive-oil")
    assert oil["pantry"] and oil["cost_to_buy_cents"] == 0
    assert sum(line["cost_to_buy_cents"] for line in d["lines"]) == d["cost_to_buy_cents"]
    assert d["store_totals"] == sorted(d["store_totals"], key=lambda s: s["total_cents"])
    assert d["allergens"] == ["wheat"] and "sesame" in d["traces"]
    assert "vegan" in d["diets"] and "gluten-free" not in d["diets"]


def test_allergy_hides_recipes_with_the_allergen_or_traces(client):
    reset_user(client)
    client.patch(f"/users/{USER}", json={"allergies": ["sesame"]})
    slugs = {c["slug"] for c in full_meal_deck(client)}
    # fattoush uses pita, which "may contain" sesame: hidden too
    assert "fattoush" not in slugs and "greek-chicken-pita" not in slugs
    assert "chicken-stir-fry" in slugs
    rid = conn_recipe_id(client, "fattoush")
    assert client.get(f"/recipes/{rid}", params={"user_id": USER}).json()["blocked_reasons"] == ["allergy:sesame"]


def conn_recipe_id(client, slug):
    pid = product_id(client, "pita-6")
    return next(r["id"] for r in client.get(f"/products/{pid}").json()["used_in"] if r["slug"] == slug)


def test_diets_filter_the_deck(client):
    reset_user(client)
    client.patch(f"/users/{USER}", json={"diets": ["vegetarian"]})
    deck = full_meal_deck(client)
    assert deck and all("vegetarian" in c["diets"] for c in deck)
    client.patch(f"/users/{USER}", json={"diets": ["low-carb"]})
    assert all(c["nutrition_per_serving"]["carbs_g"] <= 30 for c in full_meal_deck(client))
    assert client.patch(f"/users/{USER}", json={"diets": ["carnivore"]}).status_code == 422
    assert client.patch(f"/users/{USER}", json={"allergies": ["kryptonite"]}).status_code == 422
    reset_user(client)


def test_home_hides_deals_you_cant_eat(client):
    reset_user(client)
    client.patch(f"/users/{USER}", json={"allergies": ["milk"]})
    deals = client.get(f"/users/{USER}/home").json()["deals"]
    milk_groups = {"milk-2pct", "butter", "cheddar", "yogurt-greek"}
    assert deals and not any(d["product"]["group_slug"] in milk_groups for d in deals)
    reset_user(client)


def test_list_crud_and_plan(client):
    lst = client.post(f"/users/{USER}/list", json={"group_slug": "broccoli", "quantity": 2}).json()
    item = next(i for i in lst["items"] if i["group_slug"] == "broccoli")
    assert item["quantity"] == 2 and item["best"]["price_cents"] > 0
    for i in lst["items"]:
        if not i["checked"] and i["plan_store"]:
            # The store shown for an item must be one of the stores in the plan, with that store's price.
            stores = (
                lst["plan"]["best_pair"]["store_ids"]
                if lst["plan"]["recommend_pair"]
                else [lst["plan"]["best_store"]["store_id"]]
            )
            assert i["plan_store"]["store_id"] in stores
            assert i["plan_store"]["price_cents"] >= i["best"]["price_cents"]
    plan = lst["plan"]
    assert plan["best_store"]["total_cents"] == plan["single_store_totals"][0]["total_cents"]
    if plan["best_pair"]:
        assert plan["pair_savings_cents"] == plan["best_store"]["total_cents"] - plan["best_pair"]["total_cents"]

    lst = client.patch(f"/users/{USER}/list/{item['id']}", json={"checked": True}).json()
    assert next(i for i in lst["items"] if i["id"] == item["id"])["checked"]
    assert client.delete(f"/users/{USER}/list/{item['id']}").status_code == 204
    assert client.post(f"/users/{USER}/list", json={"group_slug": "unicorn"}).status_code == 422


def test_checking_an_item_records_savings_and_unchecking_removes_them(client):
    before = client.get(f"/users/{USER}/home").json()["savings"]
    lst = client.post(f"/users/{USER}/list", json={"group_slug": "cheddar"}).json()
    item = next(i for i in lst["items"] if i["group_slug"] == "cheddar")
    client.patch(f"/users/{USER}/list/{item['id']}", json={"checked": True})
    after = client.get(f"/users/{USER}/home").json()["savings"]
    assert after["purchases"] == before["purchases"] + 1
    assert after["total_cents"] >= before["total_cents"]
    client.patch(f"/users/{USER}/list/{item['id']}", json={"checked": False})
    assert client.get(f"/users/{USER}/home").json()["savings"] == before


def test_home(client):
    d = client.get(f"/users/{USER}/home").json()
    assert d["savings"]["total_cents"] > 0 and d["savings"]["purchases"] > 0  # seeded demo history
    assert d["savings"]["month_cents"] <= d["savings"]["total_cents"]
    assert d["user"]["display_name"] == "Diego"
    assert d["deals"], "seed always has sales this week"
    yours = [x["yours"] for x in d["deals"]]
    assert yours == sorted(yours, reverse=True)  # your items first
    for x in d["deals"]:
        assert x["deal"]["kind"] == "sale" and x["savings_pct"] > 0
    assert d["basket"]["best_store"] is not None


def test_profile_update(client):
    d = client.patch(f"/users/{USER}", json={"lang": "en", "favourite_store_ids": [2]}).json()
    assert d["lang"] == "en" and d["favourite_store_ids"] == [2]
    assert client.patch(f"/users/{USER}", json={"lang": "es"}).status_code == 422
    client.patch(f"/users/{USER}", json={"lang": "fr"})

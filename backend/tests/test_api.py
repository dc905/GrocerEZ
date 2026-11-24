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


def test_chef_deck_swipe_plan_and_list(client):
    client.post(f"/users/{USER}/chef/reset")
    deck = client.get(f"/users/{USER}/chef/deck", params={"limit": 25}).json()
    assert len(deck) == 21
    for card in deck:
        assert card["cost_to_buy_cents"] >= card["cost_per_serving_cents"] > 0
        assert card["coverage"] >= 0.8

    shawarma = next(c for c in deck if c["slug"] == "chicken-shawarma-bowl")
    taste = client.post(f"/users/{USER}/chef/swipe", json={"recipe_id": shawarma["id"], "liked": True}).json()
    assert "cuisine:lebanese" in taste["likes"]
    bolo = next(c for c in deck if c["slug"] == "spaghetti-bolognese")
    taste = client.post(f"/users/{USER}/chef/swipe", json={"recipe_id": bolo["id"], "liked": False}).json()
    assert "cuisine:italian" in taste["dislikes"]

    deck2 = client.get(f"/users/{USER}/chef/deck", params={"limit": 25}).json()
    slugs = [c["slug"] for c in deck2]
    assert "chicken-shawarma-bowl" not in slugs and "spaghetti-bolognese" not in slugs
    assert deck2[0]["tags"][0] == "cuisine:lebanese"  # learned taste moves Lebanese up

    plan = client.get(f"/users/{USER}/chef/plan").json()
    assert [m["slug"] for m in plan["meals"]] == ["chicken-shawarma-bowl"]
    assert plan["total_to_buy_cents"] == plan["meals"][0]["cost_to_buy_cents"]

    added = client.post(f"/users/{USER}/chef/plan/{shawarma['id']}/to-list").json()["added"]
    assert added == 7  # olive oil is pantry
    groups = {i["group_slug"] for i in client.get(f"/users/{USER}/list").json()["items"]}
    assert {"chicken-thighs", "cucumber", "yogurt-greek"} <= groups


def test_changing_your_mind_undoes_the_old_swipe(client):
    client.post(f"/users/{USER}/chef/reset")
    rid = client.get(f"/users/{USER}/chef/deck").json()[0]["id"]
    client.post(f"/users/{USER}/chef/swipe", json={"recipe_id": rid, "liked": True})
    taste = client.post(f"/users/{USER}/chef/swipe", json={"recipe_id": rid, "liked": False}).json()
    assert taste["likes"] == [] and len(taste["dislikes"]) > 0


def test_recipe_detail(client):
    deck = client.get(f"/users/{USER}/chef/deck", params={"limit": 25}).json()
    rid = next(c["id"] for c in deck if c["slug"] == "fattoush")
    d = client.get(f"/recipes/{rid}").json()
    assert d["steps_fr"] and d["steps_en"]
    oil = next(line for line in d["lines"] if line["group_slug"] == "olive-oil")
    assert oil["pantry"] and oil["cost_to_buy_cents"] == 0
    assert sum(line["cost_to_buy_cents"] for line in d["lines"]) == d["cost_to_buy_cents"]
    assert d["store_totals"] == sorted(d["store_totals"], key=lambda s: s["total_cents"])


def test_vegetarian_profile_filters_chef(client):
    client.post(f"/users/{USER}/chef/reset")
    client.patch(f"/users/{USER}", json={"diet_tags": ["vegetarian"]})
    deck = client.get(f"/users/{USER}/chef/deck", params={"limit": 25}).json()
    assert deck and all("diet:vegetarian" in c["tags"] for c in deck)
    client.patch(f"/users/{USER}", json={"diet_tags": []})
    assert client.patch(f"/users/{USER}", json={"diet_tags": ["carnivore"]}).status_code == 422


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


def test_home(client):
    d = client.get(f"/users/{USER}/home").json()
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

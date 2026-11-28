"""Sign-in, ownership, scanning new products and the flyer import."""

from datetime import date, timedelta

from app import off
from app.routers import products as products_router

USER = 1


def guest(client, name="Nadia"):
    res = client.post("/auth/guest", json={"display_name": name, "lang": "en"}, headers={"Authorization": ""})
    assert res.status_code == 201
    body = res.json()
    return body["user"]["id"], {"Authorization": f"Bearer {body['token']}"}


def test_private_routes_need_a_token(client):
    assert client.get(f"/users/{USER}/home", headers={"Authorization": ""}).status_code == 401
    assert client.get(f"/users/{USER}/home", headers={"Authorization": "Bearer nope"}).status_code == 401
    # Prices stay public.
    assert client.get("/products", headers={"Authorization": ""}).status_code == 200


def test_you_can_only_see_your_own_account(client):
    uid, h = guest(client)
    assert client.get(f"/users/{uid}/home", headers=h).status_code == 200
    assert client.get(f"/users/{USER}/home", headers=h).status_code == 403
    assert client.get(f"/users/{USER}/list", headers=h).status_code == 403


def test_new_guest_starts_empty(client):
    uid, h = guest(client)
    home = client.get(f"/users/{uid}/home", headers=h).json()
    assert home["savings"]["total_cents"] == 0 and home["list_count"] == 0
    assert client.get("/auth/me", headers=h).json()["is_guest"] is True


def test_register_login_logout_delete(client):
    uid, h = guest(client, "Sam")
    res = client.post("/auth/register", json={"email": "Sam@Example.com ", "password": "short"}, headers=h)
    assert res.status_code == 422  # password too short
    res = client.post("/auth/register", json={"email": "sam@example.com", "password": "long enough pw"}, headers=h)
    assert res.status_code == 200 and res.json()["email"] == "sam@example.com" and not res.json()["is_guest"]

    _, other = guest(client, "Copycat")
    taken = client.post(
        "/auth/register", json={"email": "SAM@example.com", "password": "long enough pw"}, headers=other
    )
    assert taken.status_code == 409

    bad = client.post("/auth/login", json={"email": "sam@example.com", "password": "wrong password"})
    assert bad.status_code == 401
    good = client.post("/auth/login", json={"email": "SAM@example.com", "password": "long enough pw"})
    assert good.status_code == 200 and good.json()["user"]["id"] == uid
    h2 = {"Authorization": f"Bearer {good.json()['token']}"}

    assert client.post("/auth/logout", headers=h2).status_code == 204
    assert client.get("/auth/me", headers=h2).status_code == 401
    assert client.get("/auth/me", headers=h).status_code == 200  # other phone still signed in

    assert client.delete("/auth/me", headers=h).status_code == 204
    assert client.get("/auth/me", headers=h).status_code == 401
    assert (
        client.post("/auth/login", json={"email": "sam@example.com", "password": "long enough pw"}).status_code == 401
    )


def test_price_reports_belong_to_the_signed_in_user(client):
    uid, h = guest(client)
    pid = next(p["id"] for p in client.get("/products", params={"q": "spaghetti"}).json())
    stores = client.get("/stores").json()
    assert (
        client.post(f"/products/{pid}/reports", json={"store_id": stores[0]["id"], "price_cents": 199}).status_code
        == 201
    )
    res = client.post(f"/products/{pid}/reports", json={"store_id": stores[0]["id"], "price_cents": 199}, headers=h)
    assert res.status_code == 201
    assert client.get(f"/users/{uid}", headers=h).json()["contributions"] == 1
    no_token = client.post(
        f"/products/{pid}/reports",
        json={"store_id": stores[0]["id"], "price_cents": 199},
        headers={"Authorization": ""},
    )
    assert no_token.status_code == 401


def test_expired_sale_is_refused(client):
    pid = client.get("/products").json()[0]["id"]
    store = client.get("/stores").json()[0]["id"]
    yesterday = (date.today() - timedelta(days=2)).isoformat()
    res = client.post(
        f"/products/{pid}/reports",
        json={"store_id": store, "price_cents": 199, "kind": "sale", "valid_until": yesterday},
    )
    assert res.status_code == 422


FAKE_OFF = off.OffProduct(
    barcode="0059749894005",
    name_fr="Croustilles nature",
    name_en="Plain chips",
    brand="Lay's",
    size_value=235,
    size_unit="g",
    allergens=[],
    traces=["milk"],
    nutrition_100={"kcal": 536, "carbs_g": 53, "sugars_g": 0.5, "fibre_g": 4, "protein_g": 6.5},
    nutriscore="E",
    image_url="https://images.openfoodfacts.org/chips.jpg",
    categories=["en:chips"],
)


def test_scan_flow_unknown_suggestion_known(client, monkeypatch):
    monkeypatch.setattr(products_router, "lookup_off", lambda code: None)
    res = client.get("/barcodes/0000000012345")
    assert res.json() == {"status": "unknown", "barcode": "0000000012345"}
    assert client.get("/barcodes/12").status_code == 422

    monkeypatch.setattr(products_router, "lookup_off", lambda code: FAKE_OFF if code == FAKE_OFF.barcode else None)
    sug = client.get("/barcodes/059749894005").json()  # UPC-A form of the same code
    assert sug["status"] == "suggestion" and sug["suggestion"]["brand"] == "Lay's"
    assert sug["suggestion"]["group_slug"] is None  # chips aren't a recipe ingredient

    # The phone sends name/size; allergens come from OFF on the server, not from the phone.
    created = client.post(
        "/products",
        json={
            "barcode": "059749894005",
            "name_fr": "Croustilles nature",
            "brand": "Lay's",
            "size_value": 235,
            "size_unit": "g",
        },
    )
    assert created.status_code == 201
    pid = created.json()["id"]
    assert created.json()["image_url"] == FAKE_OFF.image_url

    known = client.get(f"/barcodes/{FAKE_OFF.barcode}").json()
    assert known["status"] == "known" and known["product"]["id"] == pid

    store = client.get("/stores").json()[0]["id"]
    client.post(f"/products/{pid}/reports", json={"store_id": store, "price_cents": 449, "source": "scan"})
    page = client.get(f"/products/{pid}").json()
    assert page["by_store"][0]["price_cents"] == 449
    assert page["group"]["traces"] == ["milk"] and page["group"]["nutrition_source"] == "product"
    assert page["group"]["nutrition"]["kcal"] == 536
    assert client.get("/products", params={"q": "croustilles"}).json()[0]["id"] == pid

    # Adding it twice returns the same product.
    again = client.post(
        "/products", json={"barcode": FAKE_OFF.barcode, "name_fr": "Chips", "size_value": 1, "size_unit": "g"}
    )
    assert again.json()["id"] == pid


def test_products_without_group_stay_out_of_meals_and_list_math(client, monkeypatch):
    monkeypatch.setattr(products_router, "lookup_off", lambda code: None)
    res = client.post("/products", json={"name_fr": "Savon à vaisselle", "size_value": 740, "size_unit": "ml"})
    assert res.status_code == 201 and res.json()["group_slug"] is None
    page = client.get(f"/products/{res.json()['id']}").json()
    assert page["group"]["allergens_unknown"] is True and page["group"]["nutrition"] is None
    assert client.get(f"/users/{USER}/list").status_code == 200
    assert client.get(f"/users/{USER}/chef/deck").status_code == 200


def test_unknown_group_is_refused(client):
    res = client.post("/products", json={"name_fr": "Truc", "size_value": 1, "size_unit": "g", "group_slug": "nope"})
    assert res.status_code == 422


CSV = """store,product,price,regular_price,valid_until
maxi,{slug},1.11,9.99,{until}
"""


def test_flyer_import_admin_only_and_all_or_nothing(client):
    until = (date.today() + timedelta(days=5)).isoformat()
    slug = "barilla-spaghetti-900"
    good = CSV.format(slug=slug, until=until)

    uid, h = guest(client, "Not admin")
    assert client.post("/admin/flyers", json={"csv": good}, headers=h).status_code == 403

    # The demo user is made admin for this test.
    from app.db import connect
    from tests.conftest import TEST_URL

    with connect(TEST_URL) as conn:
        conn.execute("UPDATE users SET is_admin = true WHERE id = %s", (USER,))
        conn.commit()

    bad = good + "nowhere,eggs,1.00,,2099-01-01\nmaxi,no-such-product,1.00,,2099-01-01\n"
    res = client.post("/admin/flyers", json={"csv": bad}).json()
    assert res["inserted"] == 0 and len(res["errors"]) == 2  # unknown store + unknown product

    dry = client.post("/admin/flyers", json={"csv": good, "dry_run": True}).json()
    assert dry == {"inserted": 0, "valid": 1, "errors": []}

    res = client.post("/admin/flyers", json={"csv": good}).json()
    assert res["inserted"] == 1
    pid = next(p["id"] for p in client.get("/products").json() if p["slug"] == slug)
    maxi = next(r for r in client.get(f"/products/{pid}").json()["by_store"] if r["store_name"] == "Maxi")
    assert maxi["price_cents"] == 111 and maxi["kind"] == "sale" and "flyer" in maxi["sources"]


def test_household_scales_meals_and_merges_allergies(client):
    uid, h = guest(client, "Parent")
    deck = client.get(f"/users/{uid}/chef/deck", params={"limit": 40}, headers=h).json()
    meals = [d["recipe"] for d in deck if d["kind"] == "meal"]
    with_milk = [m for m in meals if "milk" in m["allergens"]]
    assert with_milk and all(m["cook_servings"] == 1 for m in meals)

    prof = client.post(
        f"/users/{uid}/household", json={"name": "Léa", "kind": "child", "allergies": ["milk"]}, headers=h
    ).json()
    assert prof["portions"] == 1.5 and prof["cook_servings"] == 2 and prof["household"][0]["name"] == "Léa"
    assert "password_hash" not in prof
    deck = client.get(f"/users/{uid}/chef/deck", params={"limit": 40}, headers=h).json()
    meals = [d["recipe"] for d in deck if d["kind"] == "meal"]
    assert meals and not [m for m in meals if "milk" in m["allergens"] or "milk" in m["traces"]]
    assert all(m["cook_servings"] == 2 for m in meals)

    mid = prof["household"][0]["id"]
    assert (
        client.put(f"/users/{uid}/household/{mid}", json={"name": "Léa", "allergies": ["nope"]}, headers=h).status_code
        == 422
    )
    prof = client.put(f"/users/{uid}/household/{mid}", json={"name": "Léa", "kind": "adult"}, headers=h).json()
    assert prof["cook_servings"] == 2 and prof["household"][0]["allergies"] == []
    prof = client.delete(f"/users/{uid}/household/{mid}", headers=h).json()
    assert prof["household"] == [] and prof["cook_servings"] == 1

    # Someone else can't touch this household.
    _, other = guest(client, "Other")
    assert client.post(f"/users/{uid}/household", json={"name": "X"}, headers=other).status_code == 403


def test_meals_per_week_and_plan_progress(client):
    uid, h = guest(client, "Planner")
    assert client.patch(f"/users/{uid}", json={"meals_per_week": 30}, headers=h).status_code == 422
    assert client.patch(f"/users/{uid}", json={"meals_per_week": 4}, headers=h).json()["meals_per_week"] == 4
    deck = client.get(f"/users/{uid}/chef/deck", headers=h).json()
    rid = next(d["recipe"]["id"] for d in deck if d["kind"] == "meal")
    client.post(f"/users/{uid}/chef/swipe", json={"recipe_id": rid, "liked": True}, headers=h)
    plan = client.get(f"/users/{uid}/chef/plan", headers=h).json()
    assert plan["progress"] == {"planned": 1, "target": 4, "remaining": 3, "done": False}


def test_chef_picks_rules_and_ai(client, monkeypatch):
    uid, h = guest(client, "Picky")
    client.patch(f"/users/{uid}", json={"allergies": ["milk"]}, headers=h)
    monkeypatch.delenv("LLM_PROVIDER", raising=False)
    res = client.get(f"/users/{uid}/chef/picks", headers=h).json()
    assert res["source"] == "rules" and len(res["picks"]) == 3
    for p in res["picks"]:
        assert "milk" not in p["recipe"]["allergens"] + p["recipe"]["traces"]
        assert p["reasons"] and p["reason_text"] is None

    asked = client.get(f"/users/{uid}/chef/picks", params={"q": "poulet"}, headers=h).json()
    assert asked["picks"][0]["reasons"][0]["code"] == "asked"

    # A fake AI that picks the last 3 candidates it was shown, plus one invented id.
    from app import llm

    class FakeAI:
        name = "fake"

        def complete(self, messages):
            import json

            meals = json.loads(messages[1]["content"])["meals"]
            chosen = [{"id": 999999, "reason": "invented"}] + [
                {"id": m["id"], "reason": "Bon choix"} for m in meals[-3:]
            ]
            return json.dumps({"picks": chosen})

    monkeypatch.setattr(llm, "get_provider", lambda: FakeAI())
    res = client.get(f"/users/{uid}/chef/picks", headers=h).json()
    assert res["source"] == "ai" and res["provider"] == "fake"
    assert len(res["picks"]) == 3 and all(p["reason_text"] == "Bon choix" for p in res["picks"])
    assert all("milk" not in p["recipe"]["allergens"] for p in res["picks"])

    class BrokenAI:
        name = "broken"

        def complete(self, messages):
            return None

    monkeypatch.setattr(llm, "get_provider", lambda: BrokenAI())
    assert client.get(f"/users/{uid}/chef/picks", headers=h).json()["source"] == "rules"

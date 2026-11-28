from app import off

PAYLOAD = {
    "status": 1,
    "product": {
        "product_name": "Lait 2 %",
        "product_name_fr": "Lait partiellement écrémé 2 %",
        "product_name_en": "2% partly skimmed milk",
        "brands": "Québon,Agropur",
        "quantity": "2 L",
        "product_quantity": "2000",
        "product_quantity_unit": "ml",
        "allergens_tags": ["en:milk"],
        "traces_tags": ["en:soybeans", "en:something-else"],
        "nutriments": {"energy-kcal_100g": 50, "carbohydrates_100g": 4.8, "sugars_100g": 4.8, "proteins_100g": 3.4},
        "nutriscore_grade": "b",
        "image_front_small_url": "https://images.openfoodfacts.org/x.jpg",
        "categories_tags": ["en:dairies", "en:milks", "en:semi-skimmed-milks"],
    },
}


def test_parse_product():
    p = off.parse_product("0055872001006", PAYLOAD)
    assert p is not None
    assert p.name_fr == "Lait partiellement écrémé 2 %" and p.name_en == "2% partly skimmed milk"
    assert p.brand == "Québon"
    assert (p.size_value, p.size_unit) == (2000, "ml")
    assert p.allergens == ["milk"] and p.traces == ["soy"]
    assert p.nutrition_100 == {"kcal": 50, "carbs_g": 4.8, "sugars_g": 4.8, "protein_g": 3.4}
    assert p.nutriscore == "B"
    assert p.image_url.startswith("https://")


def test_parse_unknown_or_nameless():
    assert off.parse_product("1", {"status": 0}) is None
    assert off.parse_product("1", {"status": 1, "product": {"brands": "X"}}) is None


def test_incomplete_nutrition_is_dropped():
    payload = {"status": 1, "product": {"product_name": "Thing", "nutriments": {"energy-kcal_100g": 10}}}
    assert off.parse_product("1", payload).nutrition_100 is None


def test_parse_size():
    assert off.parse_size("1", "kg", None) == (1000, "g")
    assert off.parse_size(None, None, "1,5 L") == (1500, "ml")
    assert off.parse_size(None, None, "500 g") == (500, "g")
    assert off.parse_size(None, None, "12 oeufs") == (12, "unit")
    assert off.parse_size(None, None, "un paquet") == (None, None)


def test_normalize_barcode():
    assert off.normalize_barcode("055872001006") == "0055872001006"  # UPC-A -> EAN-13
    assert off.normalize_barcode(" 0055-8720 01006 ") == "0055872001006"
    assert off.normalize_barcode("12345") is None
    assert off.normalize_barcode("abc") is None
    assert set(off.barcode_variants("0055872001006")) == {"0055872001006", "055872001006"}


GROUPS = {"milk-2pct": ("2% milk", "Lait 2 %"), "eggs-large": ("Eggs", "Œufs"), "cheddar": ("Cheddar", "Cheddar")}


def test_suggest_group():
    assert off.suggest_group("Œufs gros calibre", [], GROUPS) == "eggs-large"
    assert off.suggest_group("Large eggs", ["en:eggs"], GROUPS) == "eggs-large"
    assert off.suggest_group("Fromage cheddar fort", [], GROUPS) == "cheddar"
    assert off.suggest_group("Croustilles BBQ", ["en:chips"], GROUPS) is None


def test_fetch_handles_network_errors():
    import httpx

    def boom(request):
        raise httpx.ConnectError("offline")

    client = httpx.Client(transport=httpx.MockTransport(boom))
    assert off.fetch_product("0055872001006", client) is None

    ok = httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(200, json=PAYLOAD)))
    assert off.fetch_product("0055872001006", ok).brand == "Québon"

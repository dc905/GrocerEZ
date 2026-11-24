from app import dietary, seed_data
from app.dietary import GroupInfo

GROUPS = {
    "milk": GroupInfo("milk", "ml", "dairy", ("milk",), (), 50, 4.8, 4.8, 0, 3.4),
    "pita": GroupInfo("pita", "unit", None, ("wheat",), ("sesame",), 165, 33, 1, 1.3, 5.5),
    "chicken": GroupInfo("chicken", "g", "meat", (), (), 120, 0, 0, 0, 22.5),
    "rice": GroupInfo("rice", "g", None, (), (), 360, 79, 0.1, 1.3, 7),
}


def test_nutrition_per_serving_uses_the_right_basis():
    prof = dietary.recipe_profile([("milk", 500), ("pita", 2)], GROUPS, servings=2)
    # milk per 100 ml (x5), pita per unit (x2), then / 2 servings
    assert prof.per_serving.kcal == (50 * 5 + 165 * 2) / 2
    assert round(prof.per_serving.carbs_g, 1) == round((4.8 * 5 + 33 * 2) / 2, 1)


def test_diets_are_derived_from_ingredients():
    veg = dietary.recipe_profile([("milk", 200), ("rice", 100)], GROUPS, 2)
    assert {"vegetarian", "gluten-free"} <= veg.diets
    assert "vegan" not in veg.diets and "lactose-free" not in veg.diets
    meat = dietary.recipe_profile([("chicken", 500), ("rice", 100)], GROUPS, 4)
    assert "vegetarian" not in meat.diets and "lactose-free" in meat.diets


def test_traces_break_gluten_free_and_trigger_allergies():
    prof = dietary.recipe_profile([("pita", 2)], GROUPS, 2)
    assert prof.allergens == {"wheat"} and prof.traces == {"sesame"}
    reasons = dietary.blocked_reasons(prof.allergens, prof.traces, prof.diets, {"pita"}, ["sesame"], [], [])
    assert reasons == ["allergy:sesame"]


def test_unknown_ingredient_means_no_diet_promise():
    prof = dietary.recipe_profile([("rice", 100), ("mystery", 10)], GROUPS, 1)
    assert not prof.complete and prof.diets == set()


def test_low_carb_threshold():
    light = dietary.recipe_profile([("chicken", 400)], GROUPS, 2)
    heavy = dietary.recipe_profile([("rice", 300)], GROUPS, 2)
    assert "low-carb" in light.diets and "low-carb" not in heavy.diets


def test_blocked_reasons_combine():
    prof = dietary.recipe_profile([("chicken", 400), ("milk", 100)], GROUPS, 2)
    reasons = dietary.blocked_reasons(
        prof.allergens, prof.traces, prof.diets, {"chicken", "milk"}, ["milk"], ["vegetarian"], ["chicken"]
    )
    assert reasons == ["allergy:milk", "diet:vegetarian", "never:chicken"]


def test_group_blocked_reasons():
    assert dietary.group_blocked_reasons(GROUPS["pita"], [], ["gluten-free"], []) == ["diet:gluten-free"]
    assert dietary.group_blocked_reasons(GROUPS["chicken"], [], ["vegan"], []) == ["diet:vegan"]
    assert dietary.group_blocked_reasons(GROUPS["rice"], ["milk"], ["vegan"], []) == []


def test_seed_recipes_computed_diets_match_hand_labels():
    """Safety net: the seed marks which recipes SHOULD be vegetarian/vegan; the computation must agree."""
    groups = {s: GroupInfo(s, g[4], g[5], tuple(g[6]), tuple(g[7]), *g[8:13]) for s, g in seed_data.GROUPS.items()}
    for slug, *_rest in seed_data.RECIPES:
        recipe = next(r for r in seed_data.RECIPES if r[0] == slug)
        tags, ingredients, servings = recipe[6], recipe[7], recipe[5]
        prof = dietary.recipe_profile([(g, q) for g, q, _ in ingredients], groups, servings)
        assert ("vegetarian" in prof.diets) == ("diet:vegetarian" in tags), slug
        assert ("vegan" in prof.diets) == ("diet:vegan" in tags), slug

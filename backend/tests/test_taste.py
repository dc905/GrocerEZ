from app import taste
from app.taste import RecipeTags

RECIPES = [
    RecipeTags(1, ("cuisine:lebanese", "protein:chicken", "time:quick", "ing:chicken-thighs", "ing:rice")),
    RecipeTags(2, ("cuisine:italian", "protein:beef", "time:long", "ing:ground-beef", "ing:pasta")),
    RecipeTags(3, ("cuisine:lebanese", "protein:legumes", "time:quick", "ing:lentils", "ing:rice")),
    RecipeTags(4, ("cuisine:mexican", "protein:beef", "time:quick", "ing:ground-beef", "ing:tortillas")),
]


def test_meal_swipes_move_style_tags_only():
    w = taste.update_weights({}, RECIPES[0].tags, liked=True)
    assert w == {"cuisine:lebanese": 1.0, "protein:chicken": 1.0, "time:quick": 1.0}
    w = taste.update_weights(w, RECIPES[3].tags, liked=False)
    assert w["time:quick"] == 0.0
    assert w["protein:beef"] == -1.0


def test_ingredient_swipe_moves_one_tag():
    w = taste.update_ingredient({}, "lentils", liked=True)
    assert w == {"ing:lentils": 1.0}
    assert taste.update_ingredient(w, "lentils", liked=False) == {"ing:lentils": 0.0}


def test_ingredient_likes_count_half():
    w = taste.update_ingredient({"cuisine:lebanese": 1.0}, "lentils", liked=True)
    assert taste.score(RECIPES[2].tags, w) == taste.score(RECIPES[0].tags, w) + taste.INGREDIENT_FACTOR


def test_rank_puts_liked_tags_first_and_skips_hidden():
    w = taste.update_weights({}, RECIPES[0].tags, liked=True)  # likes lebanese, quick
    w = taste.update_weights(w, RECIPES[1].tags, liked=False)  # dislikes italian beef
    order = taste.rank(RECIPES, w, hidden_ids={1, 2})
    assert order[0] == 3
    assert 1 not in order and 2 not in order


def test_novelty_gives_unseen_tags_a_chance():
    w = {"cuisine:italian": -1.0, "protein:beef": -1.0, "time:long": -1.0}
    order = taste.rank(RECIPES, w, set())
    assert order.index(4) < order.index(2)


def test_disliked_ingredient_pushes_meals_down():
    w = taste.update_ingredient({}, "ground-beef", liked=False)
    order = taste.rank(RECIPES, w, set())
    assert order[-2:] == [2, 4]


def test_build_deck_onboarding_then_mix():
    deck = taste.build_deck([1, 2, 3, 4, 5, 6], ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"], 0, 14)
    assert [k for k, _ in deck[:8]] == ["ingredient"] * 8
    assert [k for k, _ in deck[8:]] == ["meal", "meal", "meal", "meal", "ingredient", "meal"]


def test_build_deck_after_onboarding():
    deck = taste.build_deck([1, 2, 3, 4, 5], ["x", "y"], 8, 10)
    assert deck == [
        ("meal", 1),
        ("meal", 2),
        ("meal", 3),
        ("meal", 4),
        ("ingredient", "x"),
        ("meal", 5),
        ("ingredient", "y"),
    ]


def test_summary():
    w = {"a": 2.0, "b": 1.0, "c": -1.0, "d": 0.0}
    assert taste.summary(w) == {"likes": ["a", "b"], "dislikes": ["c"]}

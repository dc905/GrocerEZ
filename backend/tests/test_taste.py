from app import taste
from app.taste import RecipeTags

RECIPES = [
    RecipeTags(1, ("cuisine:lebanese", "protein:chicken", "time:quick")),
    RecipeTags(2, ("cuisine:italian", "protein:beef", "time:long")),
    RecipeTags(3, ("cuisine:lebanese", "protein:legumes", "time:quick", "diet:vegetarian")),
    RecipeTags(4, ("cuisine:mexican", "protein:beef", "time:quick")),
]


def test_like_and_dislike_move_weights():
    w = taste.update_weights({}, RECIPES[0].tags, liked=True)
    assert w == {"cuisine:lebanese": 1.0, "protein:chicken": 1.0, "time:quick": 1.0}
    w = taste.update_weights(w, RECIPES[3].tags, liked=False)
    assert w["time:quick"] == 0.0
    assert w["protein:beef"] == -1.0


def test_diet_tags_are_not_learned():
    w = taste.update_weights({}, RECIPES[2].tags, liked=False)
    assert "diet:vegetarian" not in w


def test_rank_puts_liked_tags_first_and_skips_swiped():
    w = taste.update_weights({}, RECIPES[0].tags, liked=True)  # likes lebanese, quick
    w = taste.update_weights(w, RECIPES[1].tags, liked=False)  # dislikes italian beef
    order = taste.rank(RECIPES, w, swiped_ids={1, 2})
    assert order[0] == 3  # lebanese + quick
    assert 1 not in order and 2 not in order


def test_novelty_gives_unseen_tags_a_chance():
    w = {"cuisine:italian": -1.0, "protein:beef": -1.0, "time:long": -1.0}
    # Recipe 4 shares "beef" with a dislike but is otherwise new: it ranks above recipe 2.
    assert taste.rank(RECIPES, w, set()).index(4) < taste.rank(RECIPES, w, set()).index(2)


def test_vegetarian_filter():
    assert taste.rank(RECIPES, {}, set(), ["vegetarian"]) == [3]


def test_summary():
    w = {"a": 2.0, "b": 1.0, "c": -1.0, "d": 0.0}
    assert taste.summary(w) == {"likes": ["a", "b"], "dislikes": ["c"]}

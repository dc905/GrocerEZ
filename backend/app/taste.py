"""Chef's taste model: a simple, explainable tag-weight score (not ML).

Every recipe has tags such as "cuisine:lebanese", "protein:chicken",
"time:quick". A right swipe adds LIKE_STEP to each of its tags, a left swipe
subtracts DISLIKE_STEP. A recipe's score is the sum of its tag weights.

To avoid showing only one kind of meal forever, recipes with tags the user
has never reacted to get a small novelty bonus.
"""

from __future__ import annotations

from dataclasses import dataclass

LIKE_STEP = 1.0
DISLIKE_STEP = 1.0
NOVELTY_BONUS = 0.5

# Diet preference -> tag the recipe must have.
DIET_REQUIREMENTS = {
    "vegetarian": "diet:vegetarian",
    "vegan": "diet:vegan",
}


@dataclass(frozen=True)
class RecipeTags:
    recipe_id: int
    tags: tuple[str, ...]


def update_weights(weights: dict[str, float], tags: tuple[str, ...] | list[str], liked: bool) -> dict[str, float]:
    step = LIKE_STEP if liked else -DISLIKE_STEP
    new = dict(weights)
    for t in tags:
        if t.startswith("diet:"):
            continue  # diet is a hard filter set in Profile, not a taste
        new[t] = new.get(t, 0.0) + step
    return new


def score(tags: tuple[str, ...], weights: dict[str, float]) -> float:
    taste_tags = [t for t in tags if not t.startswith("diet:")]
    if not taste_tags:
        return 0.0
    base = sum(weights.get(t, 0.0) for t in taste_tags)
    unknown = sum(1 for t in taste_tags if t not in weights)
    return base + NOVELTY_BONUS * unknown / len(taste_tags)


def allowed(tags: tuple[str, ...], diet_tags: list[str]) -> bool:
    return all(DIET_REQUIREMENTS[d] in tags for d in diet_tags if d in DIET_REQUIREMENTS)


def rank(
    recipes: list[RecipeTags],
    weights: dict[str, float],
    swiped_ids: set[int],
    diet_tags: list[str] | None = None,
) -> list[int]:
    """Recipe ids for the swipe deck, best match first."""
    diet_tags = diet_tags or []
    candidates = [r for r in recipes if r.recipe_id not in swiped_ids and allowed(r.tags, diet_tags)]
    candidates.sort(key=lambda r: (-score(r.tags, weights), r.recipe_id))
    return [r.recipe_id for r in candidates]


def summary(weights: dict[str, float], n: int = 5) -> dict[str, list[str]]:
    """Top likes and dislikes, for the profile ("you like: lebanese, quick")."""
    likes = sorted((t for t, w in weights.items() if w > 0), key=lambda t: (-weights[t], t))
    dislikes = sorted((t for t, w in weights.items() if w < 0), key=lambda t: (weights[t], t))
    return {"likes": likes[:n], "dislikes": dislikes[:n]}

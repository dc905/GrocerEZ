"""Chef's taste model: a simple, explainable tag-weight score (not ML).

Every recipe has tags such as "cuisine:lebanese", "protein:chicken",
"time:quick", plus one "ing:<group>" tag per ingredient it needs
(e.g. "ing:chicken-thighs").

* Swiping a MEAL right adds LIKE_STEP to each of its style tags; left
  subtracts. Ingredient tags are not learned from meal swipes: liking a
  shawarma bowl doesn't mean you like cucumber.
* Swiping an INGREDIENT right/left moves only that "ing:" tag.
  "Never" is not a taste: it becomes a hard filter (see dietary.py).

A recipe's score = sum of its style-tag weights + INGREDIENT_FACTOR x the sum of
its ingredient-tag weights + a small bonus for style tags you haven't reacted
to yet (so the deck doesn't only show one kind of meal).
"""

from __future__ import annotations

from dataclasses import dataclass

LIKE_STEP = 1.0
DISLIKE_STEP = 1.0
NOVELTY_BONUS = 0.5
INGREDIENT_FACTOR = 0.5

# Chef starts by asking about this many ingredients, then mixes one in
# every INGREDIENT_EVERY meal cards.
ONBOARDING_INGREDIENTS = 8
INGREDIENT_EVERY = 4


@dataclass(frozen=True)
class RecipeTags:
    recipe_id: int
    tags: tuple[str, ...]


def is_ingredient_tag(tag: str) -> bool:
    return tag.startswith("ing:")


def _is_style(tag: str) -> bool:
    return not is_ingredient_tag(tag) and not tag.startswith("diet:")


def update_weights(weights: dict[str, float], tags: tuple[str, ...] | list[str], liked: bool) -> dict[str, float]:
    """Meal swipe: moves style tags only (cuisine, protein, time, style)."""
    step = LIKE_STEP if liked else -DISLIKE_STEP
    new = dict(weights)
    for t in tags:
        if _is_style(t):
            new[t] = new.get(t, 0.0) + step
    return new


def update_ingredient(weights: dict[str, float], group_slug: str, liked: bool) -> dict[str, float]:
    new = dict(weights)
    tag = f"ing:{group_slug}"
    new[tag] = new.get(tag, 0.0) + (LIKE_STEP if liked else -DISLIKE_STEP)
    return new


def score(tags: tuple[str, ...], weights: dict[str, float]) -> float:
    style = [t for t in tags if _is_style(t)]
    ingredients = [t for t in tags if is_ingredient_tag(t)]
    total = sum(weights.get(t, 0.0) for t in style)
    total += INGREDIENT_FACTOR * sum(weights.get(t, 0.0) for t in ingredients)
    if style:
        unknown = sum(1 for t in style if t not in weights)
        total += NOVELTY_BONUS * unknown / len(style)
    return total


def rank(recipes: list[RecipeTags], weights: dict[str, float], hidden_ids: set[int]) -> list[int]:
    """Recipe ids for the deck, best match first. `hidden_ids` = already swiped,
    or blocked by allergies / diets / "never" ingredients."""
    candidates = [r for r in recipes if r.recipe_id not in hidden_ids]
    candidates.sort(key=lambda r: (-score(r.tags, weights), r.recipe_id))
    return [r.recipe_id for r in candidates]


def build_deck(
    meal_ids: list[int], ingredient_slugs: list[str], ingredients_swiped: int, limit: int
) -> list[tuple[str, int | str]]:
    """Mix meals and ingredient cards: ingredients first for a new user
    (cold start), then one ingredient every INGREDIENT_EVERY meals."""
    deck: list[tuple[str, int | str]] = []
    ings = list(ingredient_slugs)
    meals = list(meal_ids)
    onboarding = max(0, ONBOARDING_INGREDIENTS - ingredients_swiped)
    while ings and onboarding and len(deck) < limit:
        deck.append(("ingredient", ings.pop(0)))
        onboarding -= 1
    since_last = 0
    while (meals or ings) and len(deck) < limit:
        if ings and (since_last >= INGREDIENT_EVERY or not meals):
            deck.append(("ingredient", ings.pop(0)))
            since_last = 0
        else:
            deck.append(("meal", meals.pop(0)))
            since_last += 1
    return deck


def summary(weights: dict[str, float], n: int = 6) -> dict[str, list[str]]:
    """Top likes and dislikes, for the profile ("you like: lebanese, chicken")."""
    likes = sorted((t for t, w in weights.items() if w > 0), key=lambda t: (-weights[t], t))
    dislikes = sorted((t for t, w in weights.items() if w < 0), key=lambda t: (weights[t], t))
    return {"likes": likes[:n], "dislikes": dislikes[:n]}

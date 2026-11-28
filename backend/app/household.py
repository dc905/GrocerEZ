"""The people a user cooks for (pure, no DB).

* Allergies: the union of everyone's. A meal must be safe for every person at
  the table, so one person's allergy hides the meal for the household.
* Diets: also the union (one vegetarian = vegetarian dinners). Simple and safe;
  per-person plates can come later.
* Portions: adults and teens count as 1, children as 0.5. Recipes and shopping
  quantities are scaled to the household, rounded up to whole packs.
"""

from __future__ import annotations

import math

PORTIONS = {"adult": 1.0, "teen": 1.0, "child": 0.5}
KINDS = tuple(PORTIONS)
MAX_MEMBERS = 12


def portions(members: list[dict]) -> float:
    """The user + everyone in their household."""
    return 1.0 + sum(PORTIONS.get(m["kind"], 1.0) for m in members)


def servings_to_cook(members: list[dict]) -> int:
    """Whole servings to cook for one meal (2.5 portions -> 3 servings)."""
    return max(1, math.ceil(portions(members)))


def merged_filters(allergies: list[str], diets: list[str], members: list[dict]) -> tuple[list[str], list[str]]:
    a = set(allergies)
    d = set(diets)
    for m in members:
        a |= set(m.get("allergies") or [])
        d |= set(m.get("diets") or [])
    return sorted(a), sorted(d)


def week_progress(planned: int, meals_per_week: int) -> dict:
    return {
        "planned": planned,
        "target": meals_per_week,
        "remaining": max(0, meals_per_week - planned),
        "done": planned >= meals_per_week,
    }

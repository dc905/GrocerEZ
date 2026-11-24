"""Allergies, diets and nutrition: pure functions, no DB.

Safety rules
------------
* Allergies are a HARD filter. A recipe is blocked if any ingredient group
  contains the allergen OR "may contain" it (traces). We'd rather hide a
  recipe that was fine than show one that isn't.
* Diets are hard filters too, derived from the ingredients (not hand-written
  tags), so a recipe can't be mislabelled vegetarian by mistake.
* Nutrition filters (lower carb, lower sugar) use fixed, visible thresholds.
  They are information, not medical advice: the app never says a meal is
  "safe" for a condition such as diabetes.
"""

from __future__ import annotations

from dataclasses import dataclass, field

# Health Canada's priority food allergens.
ALLERGENS = (
    "peanuts",
    "tree-nuts",
    "sesame",
    "milk",
    "eggs",
    "fish",
    "shellfish",
    "soy",
    "wheat",
    "mustard",
    "sulphites",
)

# Per serving thresholds for the nutrition filters (shown to the user as-is).
LOW_CARB_MAX_G = 30.0
LOW_SUGAR_MAX_G = 10.0

DIETS = ("vegetarian", "vegan", "gluten-free", "lactose-free", "low-carb", "low-sugar")


@dataclass(frozen=True)
class GroupInfo:
    """What we know about one ingredient group (e.g. "milk-2pct")."""

    slug: str
    unit: str  # 'g' | 'ml' | 'unit' : nutrition is per 100 g / 100 ml / 1 unit
    animal: str | None = None  # 'meat' | 'fish' | 'dairy' | 'egg' | None
    allergens: tuple[str, ...] = ()
    traces: tuple[str, ...] = ()
    kcal: float = 0
    carbs_g: float = 0
    sugars_g: float = 0
    fibre_g: float = 0
    protein_g: float = 0


@dataclass(frozen=True)
class Nutrition:
    kcal: float = 0
    carbs_g: float = 0
    sugars_g: float = 0
    fibre_g: float = 0
    protein_g: float = 0

    def rounded(self) -> dict:
        return {
            "kcal": round(self.kcal),
            "carbs_g": round(self.carbs_g, 1),
            "sugars_g": round(self.sugars_g, 1),
            "fibre_g": round(self.fibre_g, 1),
            "protein_g": round(self.protein_g, 1),
        }


@dataclass
class RecipeProfile:
    allergens: set[str] = field(default_factory=set)
    traces: set[str] = field(default_factory=set)
    diets: set[str] = field(default_factory=set)
    per_serving: Nutrition = field(default_factory=Nutrition)
    complete: bool = True  # False if an ingredient has no data: we can't promise anything


def _factor(info: GroupInfo, quantity: float) -> float:
    return quantity if info.unit == "unit" else quantity / 100.0


def nutrition_total(ingredients: list[tuple[str, float]], groups: dict[str, GroupInfo]) -> tuple[Nutrition, bool]:
    """Sum of nutrients for (group_slug, quantity) pairs. Returns (total, complete)."""
    k = c = s = f = p = 0.0
    complete = True
    for slug, qty in ingredients:
        info = groups.get(slug)
        if info is None:
            complete = False
            continue
        x = _factor(info, qty)
        k += info.kcal * x
        c += info.carbs_g * x
        s += info.sugars_g * x
        f += info.fibre_g * x
        p += info.protein_g * x
    return Nutrition(k, c, s, f, p), complete


def recipe_profile(ingredients: list[tuple[str, float]], groups: dict[str, GroupInfo], servings: int) -> RecipeProfile:
    """Allergens, traces, diets met and nutrition per serving for a recipe.

    `ingredients` includes pantry items (oil counts for calories)."""
    total, complete = nutrition_total(ingredients, groups)
    per = Nutrition(
        *(v / max(1, servings) for v in (total.kcal, total.carbs_g, total.sugars_g, total.fibre_g, total.protein_g))
    )
    infos = [groups[s] for s, _ in ingredients if s in groups]
    allergens = {a for i in infos for a in i.allergens}
    traces = {a for i in infos for a in i.traces} - allergens
    animals = {i.animal for i in infos if i.animal}

    diets: set[str] = set()
    if complete:  # unknown ingredient = no diet promise
        if not animals & {"meat", "fish"}:
            diets.add("vegetarian")
        if not animals:
            diets.add("vegan")
        if "wheat" not in allergens | traces:
            diets.add("gluten-free")
        if "milk" not in allergens | traces:
            diets.add("lactose-free")
        if per.carbs_g <= LOW_CARB_MAX_G:
            diets.add("low-carb")
        if per.sugars_g <= LOW_SUGAR_MAX_G:
            diets.add("low-sugar")
    return RecipeProfile(allergens, traces, diets, per, complete)


def blocked_reasons(
    profile_allergens: set[str],
    profile_traces: set[str],
    profile_diets: set[str],
    group_slugs: set[str],
    user_allergies: list[str],
    user_diets: list[str],
    user_never: list[str],
) -> list[str]:
    """Why a recipe must NOT be shown to this user (empty list = allowed).

    Reasons look like "allergy:milk", "diet:vegan", "never:onions"."""
    reasons = [f"allergy:{a}" for a in user_allergies if a in profile_allergens or a in profile_traces]
    reasons += [f"diet:{d}" for d in user_diets if d not in profile_diets]
    reasons += [f"never:{g}" for g in user_never if g in group_slugs]
    return reasons


def group_blocked_reasons(
    info: GroupInfo | None, user_allergies: list[str], user_diets: list[str], user_never: list[str]
) -> list[str]:
    """Same idea for a single product group (deals on Home, ingredient cards)."""
    if info is None:
        return []
    reasons = [f"allergy:{a}" for a in user_allergies if a in info.allergens or a in info.traces]
    if "vegetarian" in user_diets and info.animal in ("meat", "fish"):
        reasons.append("diet:vegetarian")
    if "vegan" in user_diets and info.animal:
        reasons.append("diet:vegan")
    if "gluten-free" in user_diets and "wheat" in info.allergens + info.traces:
        reasons.append("diet:gluten-free")
    if "lactose-free" in user_diets and "milk" in info.allergens + info.traces:
        reasons.append("diet:lactose-free")
    if info.slug in user_never:
        reasons.append(f"never:{info.slug}")
    return reasons

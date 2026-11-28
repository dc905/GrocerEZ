"""Open Food Facts: product names, sizes, allergens and nutrition by barcode.

Open Food Facts is a free, crowd-sourced database (ODbL licence). We only use
it for product information, never for prices. `parse_product` and
`suggest_group` are pure and unit-tested; `fetch_product` is the only network
call, with a short timeout so a slow OFF never blocks a scan.

Docs: https://openfoodfacts.github.io/openfoodfacts-server/api/
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

import httpx

from .dietary import ALLERGENS
from .services import normalize

API = "https://world.openfoodfacts.org/api/v2/product/{code}.json"
FIELDS = (
    "code,product_name,product_name_fr,product_name_en,brands,quantity,product_quantity,product_quantity_unit,"
    "allergens_tags,traces_tags,nutriments,nutriscore_grade,image_front_small_url,image_front_url,categories_tags"
)
# OFF asks every app to identify itself.
USER_AGENT = "GrocerEZ/0.2 (https://github.com/dc905/grocerez)"
TIMEOUT_S = 4.0

# OFF allergen tags -> Health Canada priority allergens used by the app.
ALLERGEN_MAP = {
    "en:peanuts": "peanuts",
    "en:nuts": "tree-nuts",
    "en:sesame-seeds": "sesame",
    "en:milk": "milk",
    "en:eggs": "eggs",
    "en:fish": "fish",
    "en:crustaceans": "shellfish",
    "en:molluscs": "shellfish",
    "en:soybeans": "soy",
    "en:gluten": "wheat",
    "en:mustard": "mustard",
    "en:sulphur-dioxide-and-sulphites": "sulphites",
}
assert set(ALLERGEN_MAP.values()) <= set(ALLERGENS)

NUTRIMENTS = {
    "kcal": "energy-kcal_100g",
    "carbs_g": "carbohydrates_100g",
    "sugars_g": "sugars_100g",
    "fibre_g": "fiber_100g",
    "protein_g": "proteins_100g",
}


@dataclass
class OffProduct:
    barcode: str
    name_fr: str
    name_en: str
    brand: str
    size_value: float | None
    size_unit: str | None  # 'g' | 'ml' | 'unit'
    allergens: list[str] = field(default_factory=list)
    traces: list[str] = field(default_factory=list)
    nutrition_100: dict[str, float] | None = None
    nutriscore: str | None = None
    image_url: str | None = None
    categories: list[str] = field(default_factory=list)

    def json(self) -> dict:
        return {
            "barcode": self.barcode,
            "name_fr": self.name_fr,
            "name_en": self.name_en,
            "brand": self.brand,
            "size_value": self.size_value,
            "size_unit": self.size_unit,
            "allergens": self.allergens,
            "traces": self.traces,
            "nutrition_100": self.nutrition_100,
            "nutriscore": self.nutriscore,
            "image_url": self.image_url,
        }


def normalize_barcode(raw: str) -> str | None:
    """Digits only, 8 to 14 long (EAN-8, UPC-A, EAN-13, GTIN-14). UPC-A is padded to EAN-13."""
    code = re.sub(r"\D", "", raw or "")
    if not 8 <= len(code) <= 14:
        return None
    if len(code) == 12:
        code = "0" + code
    return code


def barcode_variants(code: str) -> list[str]:
    """The same product can be stored as UPC-A (12) or EAN-13 (13 with a leading 0)."""
    out = [code]
    if len(code) == 13 and code.startswith("0"):
        out.append(code[1:])
    if len(code) == 12:
        out.append("0" + code)
    return out


def parse_size(product_quantity: object, unit: object, quantity_text: str | None) -> tuple[float | None, str | None]:
    """'1 kg' -> (1000, 'g'), '2 L' -> (2000, 'ml'), '12 oeufs' -> (12, 'unit')."""
    factors = {"g": (1, "g"), "kg": (1000, "g"), "mg": (0.001, "g"), "ml": (1, "ml"), "cl": (10, "ml"),
               "dl": (100, "ml"), "l": (1000, "ml")}  # fmt: skip
    try:
        value = float(product_quantity)  # type: ignore[arg-type]
        u = str(unit or "g").lower()
        if value > 0 and u in factors:
            f, base = factors[u]
            return round(value * f, 2), base
    except (TypeError, ValueError):
        pass
    if quantity_text:
        m = re.search(r"(\d+(?:[.,]\d+)?)\s*(kg|mg|g|ml|cl|dl|l)\b", quantity_text.lower())
        if m:
            f, base = factors[m.group(2)]
            return round(float(m.group(1).replace(",", ".")) * f, 2), base
        m = re.search(r"(\d+)\s*(x|un|unit|units|oeufs|œufs|eggs|pcs|pieces|morceaux)?\b", quantity_text.lower())
        if m and m.group(2):
            return float(m.group(1)), "unit"
    return None, None


def _allergens(tags: list[str] | None) -> list[str]:
    return sorted({ALLERGEN_MAP[t] for t in tags or [] if t in ALLERGEN_MAP})


def parse_product(code: str, payload: dict) -> OffProduct | None:
    """Turn an OFF API response into what the app needs. None if OFF doesn't know it."""
    if payload.get("status") != 1 or not isinstance(payload.get("product"), dict):
        return None
    p = payload["product"]
    generic = (p.get("product_name") or "").strip()
    name_fr = (p.get("product_name_fr") or generic or p.get("product_name_en") or "").strip()
    name_en = (p.get("product_name_en") or generic or name_fr).strip()
    if not name_fr and not name_en:
        return None
    size_value, size_unit = parse_size(p.get("product_quantity"), p.get("product_quantity_unit"), p.get("quantity"))
    nutriments = p.get("nutriments") or {}
    nutrition: dict[str, float] = {}
    for key, off_key in NUTRIMENTS.items():
        try:
            nutrition[key] = round(float(nutriments[off_key]), 1)
        except (KeyError, TypeError, ValueError):
            pass
    grade = str(p.get("nutriscore_grade") or "").lower()
    return OffProduct(
        barcode=code,
        name_fr=name_fr,
        name_en=name_en,
        brand=(p.get("brands") or "").split(",")[0].strip(),
        size_value=size_value,
        size_unit=size_unit,
        allergens=_allergens(p.get("allergens_tags")),
        traces=_allergens(p.get("traces_tags")),
        # Only trust nutrition when the main values are all there.
        nutrition_100=nutrition if {"kcal", "carbs_g", "protein_g"} <= nutrition.keys() else None,
        nutriscore=grade.upper() if grade in {"a", "b", "c", "d", "e"} else None,
        image_url=p.get("image_front_small_url") or p.get("image_front_url"),
        categories=list(p.get("categories_tags") or []),
    )


def fetch_product(code: str, client: httpx.Client | None = None) -> OffProduct | None:
    """Look a barcode up on OFF. Network errors count as "not found"."""
    try:
        c = client or httpx.Client(timeout=TIMEOUT_S, headers={"User-Agent": USER_AGENT})
        res = c.get(API.format(code=code), params={"fields": FIELDS, "lc": "fr"})
        if res.status_code == 404:
            return None
        res.raise_for_status()
        return parse_product(code, res.json())
    except (httpx.HTTPError, ValueError):
        return None


def _words(text: str) -> set[str]:
    return {w for w in re.split(r"[^a-z0-9]+", normalize(text)) if len(w) > 2}


def suggest_group(name: str, categories: list[str], groups: dict[str, tuple[str, str]]) -> str | None:
    """Best ingredient group for a scanned product, from its name and OFF categories.

    groups: slug -> (name_en, name_fr). Scores = words shared with the group's
    names. The person always confirms the suggestion before it's saved.
    """
    words = _words(name) | _words(" ".join(c.split(":", 1)[-1].replace("-", " ") for c in categories))
    stems = {w.rstrip("s") for w in words}  # singular/plural: "eggs" ~ "egg", "oeufs" ~ "oeuf"
    best, best_score = None, 0.0
    for slug, names in groups.items():
        for group_name in names:
            target = _words(group_name)
            if not target:
                continue
            score = len({w for w in target if w.rstrip("s") in stems}) / len(target)
            if score > best_score:
                best, best_score = slug, score
    return best if best_score >= 0.5 else None

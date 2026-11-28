"""Chef's "3 ideas for you": pure logic, no DB, no network.

How a pick is made
------------------
1. The router builds the candidates: meals the household can eat (allergies,
   diets and "never" ingredients are filtered out BEFORE anything else, so no
   AI can ever pick a blocked meal), priced with this week's prices.
2. `rule_picks` ranks them: taste + ingredients on sale + cheap per serving.
   This always works, with no key and no network.
3. If an AI provider is configured, it gets the top candidates (titles, tags,
   prices: no names, no emails) plus what the person typed, and picks 3 with
   a one-line reason. `parse_ai_picks` only accepts ids from the candidate
   list; anything else and we fall back to the rule picks.

The AI never invents prices or meals: those always come from our database.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field

from .services import normalize

PICKS = 3
AI_CANDIDATES = 12  # how many meals the AI chooses from
SALE_BONUS = 0.6  # per ingredient on sale this week
CHEAP_BONUS = 0.8  # for the cheapest meal, scaled down to 0 for the priciest


@dataclass(frozen=True)
class Candidate:
    id: int
    title_en: str
    title_fr: str
    tags: tuple[str, ...]
    ingredients: tuple[str, ...]  # names (fr + en) of what you'd buy, for text matching
    taste_score: float
    cost_per_serving_cents: int
    price_complete: bool
    on_sale: tuple[tuple[str, str], ...] = ()  # (ingredient name, store) on sale this week
    minutes: int = 30


@dataclass
class Pick:
    id: int
    score: float
    reasons: list[dict] = field(default_factory=list)  # [{"code": "on_sale", "item": ..., "store": ...}]
    reason_text: str | None = None  # AI's own sentence, in the person's language


def matches_request(c: Candidate, request: str) -> bool:
    words = [w for w in re.split(r"[^a-z0-9]+", normalize(request)) if len(w) > 2]
    if not words:
        return True
    hay = normalize(" ".join((c.title_en, c.title_fr, *c.tags, *c.ingredients)))
    return any(w in hay or w.rstrip("s") in hay for w in words)


def rule_picks(candidates: list[Candidate], request: str = "", n: int = PICKS) -> list[Pick]:
    """Best meals for this week without any AI."""
    pool = [c for c in candidates if matches_request(c, request)] or candidates
    priced = [c.cost_per_serving_cents for c in pool if c.price_complete]
    lo, hi = (min(priced), max(priced)) if priced else (0, 0)
    picks = []
    for c in pool:
        cheap = 0.0
        if c.price_complete and hi > lo:
            cheap = CHEAP_BONUS * (hi - c.cost_per_serving_cents) / (hi - lo)
        elif c.price_complete:
            cheap = CHEAP_BONUS / 2
        score = c.taste_score + SALE_BONUS * len(c.on_sale) + cheap
        reasons: list[dict] = []
        if c.on_sale:
            item, store = c.on_sale[0]
            reasons.append({"code": "on_sale", "item": item, "store": store, "count": len(c.on_sale)})
        if c.price_complete and hi > lo and c.cost_per_serving_cents <= lo + (hi - lo) / 3:
            reasons.append({"code": "cheap", "cents": c.cost_per_serving_cents})
        if c.taste_score > 0.5:
            reasons.append({"code": "taste"})
        if c.minutes <= 20:
            reasons.append({"code": "quick", "minutes": c.minutes})
        if request.strip() and matches_request(c, request):
            reasons.insert(0, {"code": "asked"})
        picks.append(Pick(c.id, round(score, 3), reasons or [{"code": "new"}]))
    picks.sort(key=lambda p: (-p.score, p.id))
    return picks[:n]


def build_messages(candidates: list[Candidate], request: str, lang: str, likes: list[str]) -> list[dict]:
    """Chat messages for an OpenAI-compatible model. Only meal data, never personal data."""
    language = "French (Quebec)" if lang == "fr" else "English"
    meals = [
        {
            "id": c.id,
            "title": c.title_fr if lang == "fr" else c.title_en,
            "tags": [t for t in c.tags if not t.startswith("ing:")],
            "cost_per_serving": f"{c.cost_per_serving_cents / 100:.2f} $" if c.price_complete else "unknown",
            "on_sale_this_week": [f"{item} ({store})" for item, store in c.on_sale],
            "minutes": c.minutes,
        }
        for c in candidates
    ]
    system = (
        "You help a Montreal household plan cheap dinners. Choose exactly 3 different meals from the list "
        "(use their id). Prefer what the person asked for, then meals using ingredients on sale, then cheap "
        "ones, then their tastes. Never invent meals, prices or health claims. For each pick write one short, "
        f"friendly reason (max 14 words) in {language}. Answer only with JSON: "
        '{"picks": [{"id": 1, "reason": "..."}]}'
    )
    user = json.dumps(
        {"request": request.strip()[:200] or None, "likes": likes[:8], "meals": meals}, ensure_ascii=False
    )
    return [{"role": "system", "content": system}, {"role": "user", "content": user}]


def parse_ai_picks(text: str, candidate_ids: set[int], n: int = PICKS) -> list[tuple[int, str]] | None:
    """Validate the model's answer. None = unusable, use the rule picks instead."""
    try:
        start, end = text.index("{"), text.rindex("}") + 1
        data = json.loads(text[start:end])
        raw = data["picks"]
    except (ValueError, KeyError, TypeError):
        return None
    out: list[tuple[int, str]] = []
    seen: set[int] = set()
    for item in raw if isinstance(raw, list) else []:
        try:
            rid = int(item["id"])
        except (KeyError, TypeError, ValueError):
            continue
        reason = str(item.get("reason") or "").strip()[:140]
        if rid in candidate_ids and rid not in seen and reason:
            out.append((rid, reason))
            seen.add(rid)
    return out[:n] if len(out) >= min(n, len(candidate_ids)) else None

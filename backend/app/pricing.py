"""Pure pricing logic: no database, no web framework, easy to unit test.

How a "current price" is decided for one product at one store
--------------------------------------------------------------
1. Active sale: sale reports whose valid_until is today or later and that were
   seen in the last SALE_LOOKBACK_DAYS days. Their median is the sale price.
2. Regular price: the median of regular reports from the last
   REGULAR_WINDOW_DAYS days. If there are none, the latest regular report from
   the last STALE_LIMIT_DAYS days is used and the price is marked stale.
3. The effective price is the sale price if there is one, otherwise the
   regular price.

Confidence (the Glassdoor idea): how many reports back the effective price and
how old the newest one is.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from itertools import combinations
from statistics import median_low

SALE_LOOKBACK_DAYS = 14
REGULAR_WINDOW_DAYS = 30
STALE_LIMIT_DAYS = 90


@dataclass(frozen=True)
class Report:
    store_id: int
    price_cents: int
    kind: str  # 'regular' | 'sale'
    source: str  # 'receipt' | 'flyer' | 'scan' | 'manual'
    observed_at: datetime
    valid_until: date | None = None


@dataclass(frozen=True)
class StorePrice:
    store_id: int
    price_cents: int  # effective price (sale if active, else regular)
    regular_cents: int | None
    kind: str  # 'regular' | 'sale'
    valid_until: date | None
    report_count: int
    last_seen: datetime
    sources: tuple[str, ...]
    stale: bool
    confidence: str  # 'high' | 'medium' | 'low'

    @property
    def savings_cents(self) -> int:
        if self.kind == "sale" and self.regular_cents:
            return max(0, self.regular_cents - self.price_cents)
        return 0


def confidence_level(report_count: int, age_days: float, stale: bool = False) -> str:
    """'high' needs 5+ reports with the newest within a week."""
    if stale:
        return "low"
    if report_count >= 5 and age_days <= 7:
        return "high"
    if report_count >= 2 and age_days <= 21:
        return "medium"
    return "low"


def _median_cents(values: list[int]) -> int:
    return median_low(values)  # always a price someone actually reported


def current_store_price(reports: list[Report], now: datetime) -> StorePrice | None:
    """Effective price for ONE product at ONE store, from its reports."""
    reports = [r for r in reports if r.observed_at <= now]
    if not reports:
        return None
    store_id = reports[0].store_id
    today = now.date()

    sales = [
        r
        for r in reports
        if r.kind == "sale"
        and r.valid_until is not None
        and r.valid_until >= today
        and (now - r.observed_at) <= timedelta(days=SALE_LOOKBACK_DAYS)
    ]
    regulars = [r for r in reports if r.kind == "regular"]
    recent_regulars = [r for r in regulars if (now - r.observed_at) <= timedelta(days=REGULAR_WINDOW_DAYS)]

    stale = False
    regular_cents: int | None = None
    regular_backing: list[Report] = []
    if recent_regulars:
        regular_cents = _median_cents([r.price_cents for r in recent_regulars])
        regular_backing = recent_regulars
    else:
        old = [r for r in regulars if (now - r.observed_at) <= timedelta(days=STALE_LIMIT_DAYS)]
        if old:
            latest = max(old, key=lambda r: r.observed_at)
            regular_cents = latest.price_cents
            regular_backing = [latest]
            stale = True

    if sales:
        backing = sales
        price = _median_cents([r.price_cents for r in sales])
        kind = "sale"
        valid_until = max(r.valid_until for r in sales if r.valid_until)
        stale = False
    elif regular_backing:
        backing = regular_backing
        price = regular_cents  # type: ignore[assignment]
        kind = "regular"
        valid_until = None
    else:
        return None

    last_seen = max(r.observed_at for r in backing)
    age_days = (now - last_seen).total_seconds() / 86400
    return StorePrice(
        store_id=store_id,
        price_cents=price,
        regular_cents=regular_cents,
        kind=kind,
        valid_until=valid_until,
        report_count=len(backing),
        last_seen=last_seen,
        sources=tuple(sorted({r.source for r in backing})),
        stale=stale,
        confidence=confidence_level(len(backing), age_days, stale),
    )


def prices_by_store(reports: list[Report], now: datetime) -> list[StorePrice]:
    """Current price at every store that has one, cheapest first."""
    by_store: dict[int, list[Report]] = {}
    for r in reports:
        by_store.setdefault(r.store_id, []).append(r)
    result = [current_store_price(rs, now) for rs in by_store.values()]
    return sorted((p for p in result if p), key=lambda p: (p.price_cents, p.store_id))


def unit_price(price_cents: int, size_value: float, size_unit: str) -> tuple[float, str]:
    """Price per 100 g / 100 ml / unit, in cents. The number that makes
    a 1 L carton and a 2 L carton comparable."""
    if size_unit in ("g", "ml"):
        return round(price_cents * 100 / float(size_value), 1), f"100{size_unit}"
    return round(price_cents / float(size_value), 1), "unit"


def daily_best_prices(reports: list[Report], now: datetime, days: int = 90) -> list[int]:
    """Cheapest effective price across stores for each of the last `days` days."""
    series = []
    for offset in range(days, -1, -1):
        day_end = (now - timedelta(days=offset)).replace(hour=23, minute=59, second=59)
        day_end = min(day_end, now)
        best = prices_by_store(reports, day_end)
        if best:
            series.append(best[0].price_cents)
    return series


def price_label(current_cents: int, history: list[int]) -> str:
    """'good' / 'normal' / 'high' compared with the 90-day range."""
    if len(history) < 7:
        return "normal"
    lo, hi = min(history), max(history)
    if hi - lo <= max(1, 0.03 * hi):
        return "normal"
    position = (current_cents - lo) / (hi - lo)
    if position <= 0.25:
        return "good"
    if position >= 0.75:
        return "high"
    return "normal"


def weekly_history(reports: list[Report], now: datetime, weeks: int = 12) -> list[dict]:
    """One point per week: median observed price per store, plus the best."""
    points = []
    for w in range(weeks - 1, -1, -1):
        end = now - timedelta(weeks=w)
        start = end - timedelta(weeks=1)
        week = [r for r in reports if start < r.observed_at <= end]
        per_store: dict[int, list[int]] = {}
        for r in week:
            per_store.setdefault(r.store_id, []).append(r.price_cents)
        stores = {sid: _median_cents(v) for sid, v in per_store.items()}
        points.append(
            {
                "week_end": end.date().isoformat(),
                "by_store": stores,
                "best_cents": min(stores.values()) if stores else None,
            }
        )
    return points


# --------------------------------------------------------------------------
# Recipes: cost of a meal
# --------------------------------------------------------------------------


@dataclass(frozen=True)
class Offer:
    """One product in a group, at one store, at its current effective price."""

    product_id: int
    product_name: str
    store_id: int
    price_cents: int
    size_value: float
    kind: str = "regular"


@dataclass(frozen=True)
class Ingredient:
    group_slug: str
    quantity: float
    pantry: bool = False


@dataclass
class IngredientCost:
    group_slug: str
    quantity: float
    pantry: bool
    offer: Offer | None
    packs: int = 0
    cost_to_buy_cents: int = 0
    cost_used_cents: int = 0


@dataclass
class RecipeCost:
    servings: int
    lines: list[IngredientCost]
    cost_to_buy_cents: int
    cost_per_serving_cents: int
    coverage: float  # share of non-pantry ingredients that have a price
    best_single_store: tuple[int, int] | None  # (store_id, cost_to_buy_cents)
    store_totals: dict[int, int] = field(default_factory=dict)


def _packs(quantity: float, size: float) -> int:
    return max(1, math.ceil(round(quantity / size, 6)))


def cost_recipe(ingredients: list[Ingredient], offers: dict[str, list[Offer]], servings: int) -> RecipeCost:
    """Two prices on purpose: what you pay at the till (whole packs) and what
    the meal really costs per serving (only the part you use)."""
    lines: list[IngredientCost] = []
    to_buy = 0
    used = 0.0
    needed = [i for i in ingredients if not i.pantry]
    priced = 0
    for ing in ingredients:
        line = IngredientCost(ing.group_slug, ing.quantity, ing.pantry, None)
        candidates = offers.get(ing.group_slug, [])
        if candidates:
            best = min(
                candidates,
                key=lambda o: (_packs(ing.quantity, o.size_value) * o.price_cents, o.store_id),
            )
            line.offer = best
            line.packs = _packs(ing.quantity, best.size_value)
            line.cost_used_cents = round(ing.quantity / best.size_value * best.price_cents)
            if not ing.pantry:
                line.cost_to_buy_cents = line.packs * best.price_cents
                to_buy += line.cost_to_buy_cents
                used += ing.quantity / best.size_value * best.price_cents
                priced += 1
        lines.append(line)

    # What would it cost to buy everything at one store?
    store_totals: dict[int, int] = {}
    store_ids = {o.store_id for group in offers.values() for o in group}
    for sid in store_ids:
        total = 0
        ok = True
        for ing in needed:
            here = [o for o in offers.get(ing.group_slug, []) if o.store_id == sid]
            if not here:
                ok = False
                break
            total += min(_packs(ing.quantity, o.size_value) * o.price_cents for o in here)
        if ok:
            store_totals[sid] = total
    best_single = min(store_totals.items(), key=lambda kv: (kv[1], kv[0])) if store_totals else None

    return RecipeCost(
        servings=servings,
        lines=lines,
        cost_to_buy_cents=to_buy,
        cost_per_serving_cents=round(used / servings) if servings else 0,
        coverage=priced / len(needed) if needed else 1.0,
        best_single_store=best_single,
        store_totals=store_totals,
    )


# --------------------------------------------------------------------------
# Shopping list: one store or two?
# --------------------------------------------------------------------------

# A second stop has to save at least this much to be worth it.
SECOND_STOP_MIN_SAVINGS_CENTS = 300


@dataclass
class ListPlan:
    single_store: dict[int, int]  # store_id -> total, only stores with every item
    best_store: tuple[int, int] | None
    best_pair: tuple[int, int, int] | None  # (store_a, store_b, total)
    pair_assignment: dict[str, int]  # group_slug -> store_id
    pair_savings_cents: int
    recommend_pair: bool
    missing_everywhere: list[str]


def plan_list(items: dict[str, int], cheapest: dict[str, dict[int, int]]) -> ListPlan:
    """items: group_slug -> packs. cheapest: group_slug -> {store_id: price per pack}.

    Checks every store alone, then every pair of stores, and only recommends
    the pair when it saves at least SECOND_STOP_MIN_SAVINGS_CENTS.
    """
    groups = [g for g in items if cheapest.get(g)]
    missing = [g for g in items if not cheapest.get(g)]
    stores = sorted({s for g in groups for s in cheapest[g]})

    single: dict[int, int] = {}
    for s in stores:
        if all(s in cheapest[g] for g in groups):
            single[s] = sum(cheapest[g][s] * items[g] for g in groups)
    best_store = min(single.items(), key=lambda kv: (kv[1], kv[0])) if single else None

    best_pair = None
    assignment: dict[str, int] = {}
    for a, b in combinations(stores, 2):
        total = 0
        chosen: dict[str, int] = {}
        ok = True
        for g in groups:
            options = [(cheapest[g][s], s) for s in (a, b) if s in cheapest[g]]
            if not options:
                ok = False
                break
            price, s = min(options)
            total += price * items[g]
            chosen[g] = s
        if ok and (best_pair is None or total < best_pair[2]):
            # Skip "pairs" where one store isn't actually used.
            if len(set(chosen.values())) == 2:
                best_pair = (a, b, total)
                assignment = chosen

    savings = 0
    if best_pair and best_store:
        savings = best_store[1] - best_pair[2]
    recommend = bool(best_pair) and (best_store is None or savings >= SECOND_STOP_MIN_SAVINGS_CENTS)
    return ListPlan(
        single_store=single,
        best_store=best_store,
        best_pair=best_pair,
        pair_assignment=assignment,
        pair_savings_cents=max(0, savings),
        recommend_pair=recommend,
        missing_everywhere=missing,
    )


# --------------------------------------------------------------------------
# Savings: what using GrocerEZ actually saved you
# --------------------------------------------------------------------------


def reference_price(per_store_cents: list[int]) -> int | None:
    """The price you'd pay "without GrocerEZ": the average across the stores
    that sell it. Deliberately not the most expensive store, so savings aren't inflated."""
    if not per_store_cents:
        return None
    return round(sum(per_store_cents) / len(per_store_cents))


def purchase_savings(paid_cents: int, reference_cents: int | None, quantity: int = 1) -> int:
    """Never negative: paying more than average isn't counted as "savings" either way."""
    if reference_cents is None:
        return 0
    return max(0, reference_cents - paid_cents) * quantity

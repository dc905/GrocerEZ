from datetime import UTC, datetime, timedelta

from app import pricing
from app.pricing import Ingredient, Offer, Report

NOW = datetime(2026, 11, 20, 12, 0, tzinfo=UTC)


def rep(price, days_ago, kind="regular", store=1, until=None, source="receipt"):
    return Report(store, price, kind, source, NOW - timedelta(days=days_ago), until)


# ---------------------------------------------------------------- confidence


def test_confidence_levels():
    assert pricing.confidence_level(5, 2) == "high"
    assert pricing.confidence_level(5, 10) == "medium"  # many reports but none this week
    assert pricing.confidence_level(2, 20) == "medium"
    assert pricing.confidence_level(1, 0) == "low"  # a single report is never trusted
    assert pricing.confidence_level(9, 1, stale=True) == "low"


# ---------------------------------------------------------------- store price


def test_regular_price_is_median_so_one_typo_does_not_move_it():
    sp = pricing.current_store_price([rep(499, 1), rep(499, 3), rep(999, 4), rep(499, 6)], NOW)
    assert sp.price_cents == 499
    assert sp.kind == "regular"
    assert sp.report_count == 4
    assert sp.confidence == "medium"  # 4 reports < 5


def test_active_sale_wins_over_regular():
    until = (NOW + timedelta(days=3)).date()
    reports = [rep(500, d) for d in range(1, 7)] + [rep(350, 2, "sale", until=until, source="flyer")]
    sp = pricing.current_store_price(reports, NOW)
    assert sp.kind == "sale"
    assert sp.price_cents == 350
    assert sp.regular_cents == 500
    assert sp.savings_cents == 150
    assert sp.valid_until == until


def test_expired_sale_is_ignored():
    """Never compare against a sale that is over: the 'you overpaid' message would be wrong."""
    expired = (NOW - timedelta(days=1)).date()
    sp = pricing.current_store_price([rep(500, 2), rep(350, 5, "sale", until=expired)], NOW)
    assert sp.kind == "regular"
    assert sp.price_cents == 500


def test_old_price_is_marked_stale_and_low_confidence():
    sp = pricing.current_store_price([rep(500, 45), rep(520, 60)], NOW)
    assert sp.stale
    assert sp.price_cents == 500  # latest one
    assert sp.confidence == "low"


def test_too_old_means_no_price():
    assert pricing.current_store_price([rep(500, 120)], NOW) is None


def test_future_reports_are_ignored():
    assert pricing.current_store_price([rep(500, -2)], NOW) is None


def test_prices_by_store_sorted_cheapest_first():
    reports = [rep(500, 1, store=1), rep(450, 1, store=2), rep(480, 2, store=3)]
    assert [p.store_id for p in pricing.prices_by_store(reports, NOW)] == [2, 3, 1]


# ---------------------------------------------------------------- unit price / label


def test_unit_price_makes_sizes_comparable():
    one_litre = pricing.unit_price(299, 1000, "ml")
    two_litre = pricing.unit_price(549, 2000, "ml")
    assert one_litre == (29.9, "100ml")
    assert two_litre[0] < one_litre[0]
    assert pricing.unit_price(499, 12, "unit") == (41.6, "unit")


def test_price_label():
    history = [400, 420, 450, 480, 500, 500, 500, 500]
    assert pricing.price_label(410, history) == "good"
    assert pricing.price_label(450, history) == "normal"
    assert pricing.price_label(495, history) == "high"
    assert pricing.price_label(500, [500] * 10) == "normal"  # flat price: nothing to say
    assert pricing.price_label(100, [500, 100]) == "normal"  # not enough history


def test_weekly_history_has_one_point_per_week():
    reports = [rep(500, 1, store=1), rep(450, 2, store=2), rep(520, 10, store=1)]
    hist = pricing.weekly_history(reports, NOW, weeks=4)
    assert len(hist) == 4
    assert hist[-1]["best_cents"] == 450
    assert hist[-2]["by_store"] == {1: 520}
    assert hist[0]["best_cents"] is None


# ---------------------------------------------------------------- recipes


def test_recipe_cost_whole_packs_vs_what_you_use():
    offers = {
        "rice": [Offer(1, "Rice 2kg", 1, 1000, 2000), Offer(2, "Rice 2kg", 2, 900, 2000)],
        "chicken": [Offer(3, "Chicken 1kg", 1, 1500, 1000)],
    }
    cost = pricing.cost_recipe(
        [Ingredient("rice", 300), Ingredient("chicken", 800), Ingredient("oil", 30, pantry=True)], offers, servings=4
    )
    # Till: one bag of rice at store 2 (9.00) + one pack of chicken (15.00)
    assert cost.cost_to_buy_cents == 2400
    # Used: 300/2000 * 900 = 135, 800/1000 * 1500 = 1200 -> 1335 / 4 servings
    assert cost.cost_per_serving_cents == 334
    assert cost.coverage == 1.0  # pantry items don't count
    # Only store 1 sells both
    assert cost.best_single_store == (1, 2500)


def test_recipe_cost_picks_fewest_packs_not_cheapest_pack():
    offers = {"beef": [Offer(1, "Beef 450g", 1, 700, 450), Offer(2, "Beef 1kg", 1, 1300, 1000)]}
    cost = pricing.cost_recipe([Ingredient("beef", 900)], offers, servings=4)
    assert cost.lines[0].offer.product_id == 2  # 1 x 13.00 beats 2 x 7.00
    assert cost.cost_to_buy_cents == 1300


def test_recipe_coverage_with_missing_ingredient():
    offers = {"rice": [Offer(1, "Rice", 1, 900, 2000)]}
    cost = pricing.cost_recipe([Ingredient("rice", 300), Ingredient("saffron", 1)], offers, servings=2)
    assert cost.coverage == 0.5
    assert cost.best_single_store is None


# ---------------------------------------------------------------- list plan


def test_list_plan_recommends_second_stop_only_when_worth_it():
    items = {"milk": 1, "eggs": 1, "chicken": 1}
    cheapest = {
        "milk": {1: 500, 2: 480},
        "eggs": {1: 400, 2: 450},
        "chicken": {1: 1500, 2: 1100},
    }
    plan = pricing.plan_list(items, cheapest)
    assert plan.best_store == (2, 2030)
    assert plan.best_pair == (1, 2, 1980)
    assert plan.pair_savings_cents == 50
    assert not plan.recommend_pair  # 0.50 isn't worth a second stop

    cheapest["eggs"][1] = 100
    plan = pricing.plan_list(items, cheapest)
    assert plan.recommend_pair
    assert plan.pair_assignment == {"milk": 2, "eggs": 1, "chicken": 2}


def test_list_plan_handles_items_nobody_sells():
    plan = pricing.plan_list({"milk": 2, "unicorn": 1}, {"milk": {1: 500}})
    assert plan.missing_everywhere == ["unicorn"]
    assert plan.best_store == (1, 1000)
    assert plan.best_pair is None


# ---------------------------------------------------------------- savings


def test_reference_price_is_the_average_not_the_max():
    assert pricing.reference_price([400, 500, 600]) == 500
    assert pricing.reference_price([]) is None


def test_purchase_savings_never_negative():
    assert pricing.purchase_savings(400, 500, quantity=2) == 200
    assert pricing.purchase_savings(600, 500) == 0
    assert pricing.purchase_savings(400, None) == 0

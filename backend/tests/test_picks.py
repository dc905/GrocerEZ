import json

from app import household, picks
from app.picks import Candidate


def cand(id, taste=0.0, cost=300, complete=True, sale=(), title="Meal", minutes=30, tags=()):
    return Candidate(id, title, title, tuple(tags), ("Poulet", "Chicken"), taste, cost, complete, tuple(sale), minutes)


def test_rules_prefer_sales_cheap_and_taste():
    cs = [
        cand(1, cost=900),
        cand(2, cost=300, sale=[("Poulet", "Super C")]),
        cand(3, taste=2.0, cost=600),
        cand(4, cost=400),
    ]
    out = picks.rule_picks(cs)
    assert [p.id for p in out] == [3, 2, 4]
    assert out[1].reasons[0] == {"code": "on_sale", "item": "Poulet", "store": "Super C", "count": 1}
    assert {"code": "cheap", "cents": 300} in out[1].reasons


def test_request_filters_when_something_matches():
    cs = [cand(1, taste=5, title="Pâtes"), cand(2, title="Tacos au boeuf"), cand(3, title="Chili")]
    out = picks.rule_picks(cs, "tacos")
    assert out[0].id == 2 and out[0].reasons[0] == {"code": "asked"}
    assert len(picks.rule_picks(cs, "sushi")) == 3  # nothing matches: ignore the request


def test_incomplete_prices_get_no_cheap_bonus():
    out = picks.rule_picks([cand(1, cost=0, complete=False), cand(2, cost=500)])
    assert out[0].id == 2


def test_messages_hold_no_personal_data_and_ask_for_json():
    msgs = picks.build_messages(
        [cand(1, title="Chili", sale=[("Boeuf", "Maxi")])], "pas cher", "fr", ["cuisine:mexican"]
    )
    payload = json.loads(msgs[1]["content"])
    assert payload["meals"][0] == {
        "id": 1,
        "title": "Chili",
        "tags": [],
        "cost_per_serving": "3.00 $",
        "on_sale_this_week": ["Boeuf (Maxi)"],
        "minutes": 30,
    }
    assert "French" in msgs[0]["content"] and "JSON" in msgs[0]["content"]


def test_parse_ai_picks_only_accepts_candidates():
    ids = {1, 2, 3, 4}
    good = (
        'Sure! {"picks": [{"id": 2, "reason": "Le poulet est en spécial"}, '
        '{"id": "4", "reason": "Rapide"}, {"id": 1, "reason": "Pas cher"}]}'
    )
    assert picks.parse_ai_picks(good, ids) == [(2, "Le poulet est en spécial"), (4, "Rapide"), (1, "Pas cher")]
    invented = '{"picks": [{"id": 99, "reason": "x"}, {"id": 2, "reason": "y"}, {"id": 2, "reason": "dup"}]}'
    assert picks.parse_ai_picks(invented, ids) is None  # only one usable pick
    assert picks.parse_ai_picks("no json here", ids) is None
    assert picks.parse_ai_picks('{"picks": "nope"}', ids) is None
    assert picks.parse_ai_picks('{"picks": [{"id": 1, "reason": "ok"}]}', {1}) == [(1, "ok")]


def test_household_portions_and_filters():
    members = [
        {"kind": "adult", "allergies": ["peanuts"], "diets": []},
        {"kind": "child", "allergies": ["milk"], "diets": ["vegetarian"]},
    ]
    assert household.portions(members) == 2.5
    assert household.servings_to_cook(members) == 3
    assert household.servings_to_cook([]) == 1
    assert household.merged_filters(["eggs"], [], members) == (["eggs", "milk", "peanuts"], ["vegetarian"])
    assert household.week_progress(2, 5) == {"planned": 2, "target": 5, "remaining": 3, "done": False}

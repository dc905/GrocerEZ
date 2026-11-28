from datetime import date

from app import flyers

TODAY = date(2026, 12, 3)


def test_parse_good_csv():
    text = """store,product,price,regular_price,valid_from,valid_until
maxi,burnbrae-eggs-12,3.99,5.49,2026-12-03,2026-12-09
SuperC,0628915600011,"2,50",,,2026-12-09

"""
    deals, errors = flyers.parse_csv(text, TODAY)
    assert errors == []
    assert deals[0] == flyers.FlyerDeal(2, "maxi", "burnbrae-eggs-12", 399, 549, TODAY, date(2026, 12, 9))
    assert deals[1].store == "superc" and deals[1].price_cents == 250 and deals[1].valid_from == TODAY


def test_every_problem_is_reported_with_its_line():
    text = """store,product,price,regular_price,valid_until
maxi,eggs,abc,,2026-12-09
maxi,eggs,3.99,2.99,2026-12-09
maxi,eggs,3.99,,2026-11-30
maxi,eggs,3.99,,soon
"""
    deals, errors = flyers.parse_csv(text, TODAY)
    assert deals == []
    assert [e.split(":")[0] for e in errors] == ["Line 2", "Line 3", "Line 4", "Line 5"]
    assert "regular_price must be higher" in errors[1]
    assert "already over" in errors[2]


def test_missing_columns():
    deals, errors = flyers.parse_csv("store,price\nmaxi,1", TODAY)
    assert deals == [] and "product" in errors[0] and "valid_until" in errors[0]


def test_parse_price():
    assert flyers.parse_price("4,99 $") == 499
    assert flyers.parse_price("0") is None
    assert flyers.parse_price("") is None

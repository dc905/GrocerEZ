"""Bulk import of flyer deals from a CSV file (pure parsing, no DB).

Format, one deal per line (header required, columns in any order):

    store,product,price,regular_price,valid_from,valid_until
    maxi,burnbrae-eggs-12,3.99,5.49,2026-12-03,2026-12-09
    superc,0628915600011,2.50,,2026-12-03,2026-12-09

* store: store slug (maxi, superc, walmart, provigo, metro, iga)
* product: product slug or barcode
* price: the sale price, "3.99" or "3,99"
* regular_price: optional; also saved as a regular-price report
* valid_from: optional, defaults to today (Quebec flyers run Thursday to Wednesday)
* valid_until: required: sales without an end date are refused

We type deals in from the paper / PDF flyer ourselves; flyer sites are never
scraped (see README).
"""

from __future__ import annotations

import csv
import io
from dataclasses import dataclass
from datetime import date

REQUIRED = {"store", "product", "price", "valid_until"}


@dataclass(frozen=True)
class FlyerDeal:
    line: int
    store: str
    product: str
    price_cents: int
    regular_cents: int | None
    valid_from: date
    valid_until: date


def parse_price(text: str) -> int | None:
    t = (text or "").strip().replace("$", "").replace(" ", "").replace(",", ".")
    if not t:
        return None
    try:
        cents = round(float(t) * 100)
    except ValueError:
        return None
    return cents if 0 < cents < 100_000 else None


def parse_csv(text: str, today: date) -> tuple[list[FlyerDeal], list[str]]:
    """Returns (deals, errors). Each error names its line so it's easy to fix."""
    reader = csv.DictReader(io.StringIO(text.strip()))
    headers = {h.strip().lower() for h in reader.fieldnames or []}
    missing = REQUIRED - headers
    if missing:
        return [], [f"Missing columns: {', '.join(sorted(missing))}"]
    deals: list[FlyerDeal] = []
    errors: list[str] = []
    for n, raw in enumerate(reader, start=2):
        row = {(k or "").strip().lower(): (v or "").strip() for k, v in raw.items()}
        if not any(row.values()):
            continue
        problems = []
        price = parse_price(row.get("price", ""))
        if price is None:
            problems.append("bad price")
        regular = parse_price(row.get("regular_price", "")) if row.get("regular_price") else None
        if row.get("regular_price") and regular is None:
            problems.append("bad regular_price")
        if price is not None and regular is not None and regular <= price:
            problems.append("regular_price must be higher than the sale price")
        try:
            until = date.fromisoformat(row.get("valid_until", ""))
        except ValueError:
            until = None
            problems.append("valid_until must be YYYY-MM-DD")
        try:
            start = date.fromisoformat(row["valid_from"]) if row.get("valid_from") else today
        except ValueError:
            start = today
            problems.append("valid_from must be YYYY-MM-DD")
        if until is not None and until < start:
            problems.append("valid_until is before valid_from")
        if until is not None and until < today:
            problems.append("this sale is already over")
        if not row.get("store"):
            problems.append("store is empty")
        if not row.get("product"):
            problems.append("product is empty")
        if problems:
            errors.append(f"Line {n}: {'; '.join(problems)}")
            continue
        deals.append(
            FlyerDeal(n, row["store"].lower(), row["product"], price, regular, start, until)  # type: ignore[arg-type]
        )
    return deals, errors

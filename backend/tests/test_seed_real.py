"""Real mode = what testers get: the catalogue, but not one fake price or account."""

from app.db import connect
from app.seed import seed
from tests.conftest import TEST_URL, _ensure_database

REAL_URL = TEST_URL + "_real"


def test_real_seed_has_no_fake_data():
    _ensure_database(REAL_URL)
    with connect(REAL_URL) as conn:
        seed(conn, demo=False)
        one = lambda sql: conn.execute(sql).fetchone()["n"]  # noqa: E731
        assert one("SELECT count(*) AS n FROM price_reports") == 0
        assert one("SELECT count(*) AS n FROM users") == 0
        assert one("SELECT count(*) AS n FROM purchases") == 0
        assert one("SELECT count(*) AS n FROM products WHERE barcode IS NOT NULL") == 0  # demo barcodes are fake
        assert one("SELECT count(*) AS n FROM products") > 20
        assert one("SELECT count(*) AS n FROM recipes") > 10

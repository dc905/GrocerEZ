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


def test_migrations_run_once_in_order(tmp_path):
    from app import migrate

    (tmp_path / "0002_second.sql").write_text("ALTER TABLE mig_demo ADD COLUMN b INT;")
    (tmp_path / "0001_first.sql").write_text("CREATE TABLE mig_demo (a INT);")
    (tmp_path / "notes.sql").write_text("this is ignored: no number prefix")
    _ensure_database(REAL_URL)
    with connect(REAL_URL) as conn:
        conn.execute("DROP TABLE IF EXISTS mig_demo")
        conn.execute("DROP TABLE IF EXISTS schema_migrations")
        conn.commit()
        assert migrate.migrate(conn, tmp_path) == ["0001_first.sql", "0002_second.sql"]
        assert migrate.migrate(conn, tmp_path) == []
        conn.execute("INSERT INTO mig_demo (a, b) VALUES (1, 2)")

        # A broken migration leaves nothing behind and isn't marked as applied.
        (tmp_path / "0003_broken.sql").write_text("ALTER TABLE mig_demo ADD COLUMN c INT; SELECT nope;")
        try:
            migrate.migrate(conn, tmp_path)
            raise AssertionError("should have failed")
        except Exception as e:  # noqa: BLE001
            assert "nope" in str(e)
        conn.rollback()
        assert [p.name for p in migrate.pending(conn, tmp_path)] == ["0003_broken.sql"]
        cols = {
            r["column_name"]
            for r in conn.execute("SELECT column_name FROM information_schema.columns WHERE table_name='mig_demo'")
        }
        assert cols == {"a", "b"}
        conn.execute("DROP TABLE mig_demo")
        conn.commit()


def test_fresh_seed_marks_migrations_applied():
    from app import migrate

    with connect(REAL_URL) as conn:
        seed(conn, demo=False)
        assert migrate.pending(conn) == []

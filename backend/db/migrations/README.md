# Migrations

One file per schema change, named `NNNN_short_name.sql` (e.g. `0001_product_ratings.sql`),
containing the `ALTER TABLE` / `CREATE TABLE` statements that take an existing
database to the new schema. Also make the same change in `../schema.sql`.

The server applies pending files on start (`python -m app.migrate`).
Never edit a migration that has already run in production: add a new one.

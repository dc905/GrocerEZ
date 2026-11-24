-- GrocerEZ database schema (PostgreSQL 16)
--
-- Core idea: prices are never stored as a single "current price" column.
-- Every observation (receipt line, flyer entry, barcode scan, manual entry)
-- is one row in price_reports. The current price and its confidence are
-- computed from those rows (see app/pricing.py), the same way Glassdoor
-- shows a salary together with how many people reported it.

DROP TABLE IF EXISTS shopping_list_items, swipes, user_taste, users,
    recipe_ingredients, recipes, price_reports, products, stores CASCADE;

CREATE TABLE stores (
    id          SERIAL PRIMARY KEY,
    slug        TEXT NOT NULL UNIQUE,
    name        TEXT NOT NULL,
    color       TEXT NOT NULL            -- brand colour used by the app
);

CREATE TABLE products (
    id              SERIAL PRIMARY KEY,
    slug            TEXT NOT NULL UNIQUE,
    -- Products that can replace each other share a group (e.g. "milk-2pct").
    -- Recipes point at groups, so the app can pick the cheapest product.
    group_slug      TEXT NOT NULL,
    name_en         TEXT NOT NULL,
    name_fr         TEXT NOT NULL,
    brand           TEXT NOT NULL,
    category        TEXT NOT NULL,
    size_value      NUMERIC(10, 2) NOT NULL CHECK (size_value > 0),
    size_unit       TEXT NOT NULL CHECK (size_unit IN ('g', 'ml', 'unit')),
    store_brand_of  INT REFERENCES stores (id),   -- NULL = national brand
    barcode         TEXT UNIQUE,
    nutriscore      CHAR(1),                      -- from Open Food Facts later
    emoji           TEXT NOT NULL DEFAULT '🛒'
);
CREATE INDEX products_group_idx ON products (group_slug);

CREATE TABLE price_reports (
    id           BIGSERIAL PRIMARY KEY,
    product_id   INT NOT NULL REFERENCES products (id) ON DELETE CASCADE,
    store_id     INT NOT NULL REFERENCES stores (id),
    price_cents  INT NOT NULL CHECK (price_cents > 0),
    kind         TEXT NOT NULL CHECK (kind IN ('regular', 'sale')),
    source       TEXT NOT NULL CHECK (source IN ('receipt', 'flyer', 'scan', 'manual')),
    observed_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    valid_until  DATE,                            -- sale end date (flyers)
    user_id      INT,
    CHECK (kind = 'regular' OR valid_until IS NOT NULL)
);
CREATE INDEX price_reports_lookup_idx
    ON price_reports (product_id, store_id, observed_at DESC);

CREATE TABLE recipes (
    id            SERIAL PRIMARY KEY,
    slug          TEXT NOT NULL UNIQUE,
    title_en      TEXT NOT NULL,
    title_fr      TEXT NOT NULL,
    emoji         TEXT NOT NULL,
    minutes       INT NOT NULL,
    servings      INT NOT NULL CHECK (servings > 0),
    -- Tags drive the swipe "taste" model: cuisine:*, protein:*, time:*, diet:*
    tags          TEXT[] NOT NULL DEFAULT '{}',
    steps_en      TEXT[] NOT NULL DEFAULT '{}',
    steps_fr      TEXT[] NOT NULL DEFAULT '{}'
);

CREATE TABLE recipe_ingredients (
    recipe_id   INT NOT NULL REFERENCES recipes (id) ON DELETE CASCADE,
    group_slug  TEXT NOT NULL,
    quantity    NUMERIC(10, 2) NOT NULL,   -- in the group's size_unit
    pantry      BOOLEAN NOT NULL DEFAULT false, -- salt, oil...: not counted in cost to buy
    PRIMARY KEY (recipe_id, group_slug)
);

CREATE TABLE users (
    id              SERIAL PRIMARY KEY,
    display_name    TEXT NOT NULL,
    lang            TEXT NOT NULL DEFAULT 'fr' CHECK (lang IN ('fr', 'en')),
    neighbourhood   TEXT,
    diet_tags       TEXT[] NOT NULL DEFAULT '{}',   -- e.g. {vegetarian}
    favourite_store_ids INT[] NOT NULL DEFAULT '{}'
);

CREATE TABLE user_taste (
    user_id  INT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    tag      TEXT NOT NULL,
    weight   REAL NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, tag)
);

CREATE TABLE swipes (
    user_id     INT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    recipe_id   INT NOT NULL REFERENCES recipes (id) ON DELETE CASCADE,
    liked       BOOLEAN NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, recipe_id)
);

CREATE TABLE shopping_list_items (
    id          SERIAL PRIMARY KEY,
    user_id     INT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    group_slug  TEXT NOT NULL,
    quantity    INT NOT NULL DEFAULT 1 CHECK (quantity > 0),  -- number of packs
    checked     BOOLEAN NOT NULL DEFAULT false,
    recipe_id   INT REFERENCES recipes (id) ON DELETE SET NULL,
    UNIQUE (user_id, group_slug)
);

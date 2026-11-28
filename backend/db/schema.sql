-- GrocerEZ database schema (PostgreSQL 16)
--
-- Core idea: prices are never stored as a single "current price" column.
-- Every observation (receipt line, flyer entry, barcode scan, manual entry)
-- is one row in price_reports. The current price and its confidence are
-- computed from those rows (see app/pricing.py), the same way Glassdoor
-- shows a salary together with how many people reported it.

DROP TABLE IF EXISTS household_members, sessions, purchases, ingredient_swipes, shopping_list_items, swipes,
    user_taste, users, recipe_ingredients, recipes, price_reports, products, ingredient_groups, stores CASCADE;

CREATE TABLE stores (
    id          SERIAL PRIMARY KEY,
    slug        TEXT NOT NULL UNIQUE,
    name        TEXT NOT NULL,
    color       TEXT NOT NULL            -- brand colour used by the app
);

-- An ingredient group = products that can replace each other ("milk-2pct").
-- Allergens and nutrition live here, so recipes and diets are computed from them.
-- Nutrition is per 100 g / 100 ml, or per unit when unit = 'unit'.
CREATE TABLE ingredient_groups (
    slug        TEXT PRIMARY KEY,
    name_en     TEXT NOT NULL,
    name_fr     TEXT NOT NULL,
    emoji       TEXT NOT NULL,
    category    TEXT NOT NULL,
    unit        TEXT NOT NULL CHECK (unit IN ('g', 'ml', 'unit')),
    animal      TEXT CHECK (animal IN ('meat', 'fish', 'dairy', 'egg')),
    allergens   TEXT[] NOT NULL DEFAULT '{}',
    traces      TEXT[] NOT NULL DEFAULT '{}',   -- "may contain"
    kcal        REAL NOT NULL,
    carbs_g     REAL NOT NULL,
    sugars_g    REAL NOT NULL,
    fibre_g     REAL NOT NULL,
    protein_g   REAL NOT NULL,
    swipeable   BOOLEAN NOT NULL DEFAULT true   -- shown as an ingredient card in Chef
);

CREATE TABLE products (
    id              SERIAL PRIMARY KEY,
    slug            TEXT NOT NULL UNIQUE,
    -- Products that can replace each other share a group (e.g. "milk-2pct").
    -- Recipes point at groups, so the app can pick the cheapest product.
    -- NULL = scanned product that isn't a recipe ingredient (chips, soap...).
    group_slug      TEXT REFERENCES ingredient_groups (slug),
    name_en         TEXT NOT NULL,
    name_fr         TEXT NOT NULL,
    brand           TEXT NOT NULL,
    category        TEXT NOT NULL,
    size_value      NUMERIC(10, 2) NOT NULL CHECK (size_value > 0),
    size_unit       TEXT NOT NULL CHECK (size_unit IN ('g', 'ml', 'unit')),
    store_brand_of  INT REFERENCES stores (id),   -- NULL = national brand
    barcode         TEXT UNIQUE,
    nutriscore      CHAR(1),                      -- from Open Food Facts
    emoji           TEXT NOT NULL DEFAULT '🛒',
    -- Product-level data from Open Food Facts. NULL = unknown: fall back to the group.
    image_url       TEXT,
    allergens       TEXT[],
    traces          TEXT[],
    nutrition_100   JSONB,                        -- {kcal, carbs_g, sugars_g, fibre_g, protein_g} per 100 g/ml
    off_synced_at   TIMESTAMPTZ,
    created_by      INT,                          -- user who added it by scanning (NULL = catalogue)
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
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
    user_id      INT,                             -- who reported it (NULL = import / demo)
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
    -- Tags drive the swipe "taste" model: cuisine:*, protein:*, time:*, style:*
    -- (diets and allergens are computed from the ingredients, never hand-tagged)
    tags          TEXT[] NOT NULL DEFAULT '{}',
    steps_en      TEXT[] NOT NULL DEFAULT '{}',
    steps_fr      TEXT[] NOT NULL DEFAULT '{}'
);

CREATE TABLE recipe_ingredients (
    recipe_id   INT NOT NULL REFERENCES recipes (id) ON DELETE CASCADE,
    group_slug  TEXT NOT NULL REFERENCES ingredient_groups (slug),
    quantity    NUMERIC(10, 2) NOT NULL,   -- in the group's size_unit
    pantry      BOOLEAN NOT NULL DEFAULT false, -- salt, oil...: not counted in cost to buy
    PRIMARY KEY (recipe_id, group_slug)
);

CREATE TABLE users (
    id              SERIAL PRIMARY KEY,
    display_name    TEXT NOT NULL,
    -- Accounts start as "guest" (a token on the phone). Adding an email and a
    -- password lets the person sign in again on another phone.
    email           TEXT UNIQUE,
    password_hash   TEXT,
    is_admin        BOOLEAN NOT NULL DEFAULT false,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    meals_per_week  INT NOT NULL DEFAULT 5 CHECK (meals_per_week BETWEEN 1 AND 21),
    lang            TEXT NOT NULL DEFAULT 'fr' CHECK (lang IN ('fr', 'en')),
    neighbourhood   TEXT,
    allergies       TEXT[] NOT NULL DEFAULT '{}',   -- hard filter, see app/dietary.py
    diets           TEXT[] NOT NULL DEFAULT '{}',   -- vegetarian, gluten-free, low-carb...
    never_groups    TEXT[] NOT NULL DEFAULT '{}',   -- ingredients swiped "never"
    favourite_store_ids INT[] NOT NULL DEFAULT '{}'
);

-- Only a hash of each sign-in token is stored, never the token itself.
CREATE TABLE sessions (
    token_hash    TEXT PRIMARY KEY,
    user_id       INT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_used_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- People the user cooks for. Their allergies and diets apply to every meal,
-- and their portions scale recipes and shopping quantities.
CREATE TABLE household_members (
    id          SERIAL PRIMARY KEY,
    user_id     INT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name        TEXT NOT NULL,
    kind        TEXT NOT NULL DEFAULT 'adult' CHECK (kind IN ('adult', 'teen', 'child')),
    allergies   TEXT[] NOT NULL DEFAULT '{}',
    diets       TEXT[] NOT NULL DEFAULT '{}',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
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
    group_slug  TEXT NOT NULL REFERENCES ingredient_groups (slug),
    quantity    INT NOT NULL DEFAULT 1 CHECK (quantity > 0),  -- number of packs
    checked     BOOLEAN NOT NULL DEFAULT false,
    recipe_id   INT REFERENCES recipes (id) ON DELETE SET NULL,
    UNIQUE (user_id, group_slug)
);

CREATE TABLE ingredient_swipes (
    user_id     INT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    group_slug  TEXT NOT NULL REFERENCES ingredient_groups (slug),
    verdict     TEXT NOT NULL CHECK (verdict IN ('like', 'dislike', 'never')),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, group_slug)
);

-- Something the user bought. For now created by checking an item off the list
-- (source 'list'); receipt scanning will add rows with source 'receipt'.
CREATE TABLE purchases (
    id               BIGSERIAL PRIMARY KEY,
    user_id          INT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    list_item_id     INT UNIQUE REFERENCES shopping_list_items (id) ON DELETE SET NULL,
    group_slug       TEXT NOT NULL REFERENCES ingredient_groups (slug),
    store_id         INT NOT NULL REFERENCES stores (id),
    quantity         INT NOT NULL CHECK (quantity > 0),
    paid_cents       INT NOT NULL CHECK (paid_cents > 0),     -- per pack
    reference_cents  INT NOT NULL CHECK (reference_cents > 0), -- average across stores, per pack
    source           TEXT NOT NULL CHECK (source IN ('list', 'receipt')),
    purchased_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX purchases_user_idx ON purchases (user_id, purchased_at DESC);

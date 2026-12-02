# GrocerEZ: notes for Claude Code

Montreal grocery price comparison + meal planner. Monorepo:

- `backend/`: FastAPI + PostgreSQL 16 (psycopg 3, raw SQL, no ORM). Python 3.11+.
- `mobile/`: Expo SDK 58, React Native, TypeScript (strict), expo-router (file-based routes in `app/`).

## Commands

```bash
# backend (from backend/)
python -m app.seed                 # drop + recreate schema, load DEMO data (fake prices + demo user)
python -m app.seed --real          # drop + recreate schema, catalogue only (what production uses)
python -m app.admin stats          # also: make-admin <email>, import-flyer <csv> [--dry-run]
uvicorn app.main:app --reload
pytest -q                          # needs Postgres; TEST_DATABASE_URL, default .../grocerez_test
ruff check . && ruff format .

# mobile (from mobile/)
npx expo start
npm run typecheck
npm test
```

Always run the backend tests, `npm run typecheck` and `npm test` before committing.

## Architecture rules

- **Pricing, taste and dietary logic stay pure.** `app/pricing.py`, `app/taste.py` and `app/dietary.py` have no DB or FastAPI imports and get unit tests. Routers load rows, call these functions and shape the JSON.
- **Never store a "current price".** Every observation is a row in `price_reports`; current price, confidence and labels are computed. New data sources (receipts, flyers, barcode scans) only INSERT reports with the right `source`.
- Sale reports must have `valid_until`. Expired sales are never used for comparisons.
- Money is always **integer cents**. Format only in the UI (`mobile/lib/format.ts`).
- Recipes reference **`group_slug`** (substitutable products), never a specific product.
- **Allergies and "never" ingredients are hard filters**, traces included. Diets are computed from `ingredient_groups`, never hand-tagged. Nutrition is information, never medical advice: don't add wording that calls a meal "safe" for a condition.
- All user-facing strings go in `mobile/lib/i18n.tsx` in **French and English** (French first). No hard-coded UI text.
- **Schema changes:** edit `backend/db/schema.sql` (the full current schema) AND add `backend/db/migrations/NNNN_name.sql` with the `ALTER` statements for existing databases. The server runs `python -m app.migrate` on start. Never edit a migration that already ran.
- **Auth:** bearer tokens (`app/auth.py`). `/users/{user_id}/…` routers use `auth.require_owner`, so a token only reaches its own user. Never trust a `user_id` from a request body. `POST /auth/demo` exists only with `DEMO_LOGIN=1` (never in production). Mobile: `lib/session.tsx` holds the session; `api.ts` builds `/users/<me>` per call.
- **Household:** allergies and diets of every member are merged into the hard filters (`services.user_filters`); recipe quantities scale to `services.cook_servings(user)`. Load members with `services.load_household` before filtering.
- **Open Food Facts / AI:** network calls only in `off.fetch_product` and `llm.OpenAICompatible.complete`, both with short timeouts and returning None on failure. Tests mock them (`products_router.lookup_off`, `llm.get_provider`). Allergen data on products comes from OFF on the server, never from the phone. The AI only chooses among pre-filtered candidates and never sees personal data.
- **Demo vs real data:** never add fake prices to real mode; demo-only code paths stay in `seed.py`.
- **App name:** only in `mobile/lib/brand.ts` (UI strings use `{app}`), `mobile/app.json` and `mobile/public/manifest.json`. The name isn't final: never hard-code it elsewhere.
- **Web version:** `lib/pwa.ts` (install tags + `installMode`, unit-tested), `components/InstallCard.tsx` (iPhone guide / Android install), `components/WebBarcodeScanner.web.tsx` (ZXing in the browser; the native file is a stub). `public/` is copied as-is into the web build.
- The API address is resolved in `mobile/lib/api-url.ts` (env override, else the Expo dev server's host on port 8000).

## Conventions

- Python: type hints, ruff (line length 120). SQL uses `%s` parameters, never f-strings with user input.
- TypeScript: functional components, `@/` imports, shared UI pieces in `components/ui.tsx`, API shapes in `lib/types.ts` kept in sync with the routers. Use `Text` from `@/components/Text` (Inter font), not React Native's. Animations use Reanimated; gestures use Gesture Handler v3 hooks (`usePanGesture`). `npm run format` runs Prettier.
- Commits: short imperative subject. **Do not add Co-Authored-By or Claude session trailers.**
- The demo data in `app/seed_data.py` is fake; don't present it as real prices.

# GrocerEZ: notes for Claude Code

Montreal grocery price comparison + meal planner. Monorepo:

- `backend/`: FastAPI + PostgreSQL 16 (psycopg 3, raw SQL, no ORM). Python 3.11+.
- `mobile/`: Expo SDK 58, React Native, TypeScript (strict), expo-router (file-based routes in `app/`).

## Commands

```bash
# backend (from backend/)
python -m app.seed                 # drop + recreate schema, load demo data (DATABASE_URL)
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
- Schema changes: edit `backend/db/schema.sql` (no migration tool yet; the seed recreates everything).
- No auth yet: the app runs as user 1 (`USER_ID` in `mobile/lib/api.ts`).
- The API address is resolved in `mobile/lib/api-url.ts` (env override, else the Expo dev server's host on port 8000).

## Conventions

- Python: type hints, ruff (line length 120). SQL uses `%s` parameters, never f-strings with user input.
- TypeScript: functional components, `@/` imports, shared UI pieces in `components/ui.tsx`, API shapes in `lib/types.ts` kept in sync with the routers. Use `Text` from `@/components/Text` (Inter font), not React Native's. Animations use Reanimated; gestures use Gesture Handler v3 hooks (`usePanGesture`). `npm run format` runs Prettier.
- Commits: short imperative subject. **Do not add Co-Authored-By or Claude session trailers.**
- The demo data in `app/seed_data.py` is fake; don't present it as real prices.

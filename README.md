# GrocerEZ

**Montreal grocery prices you can trust, turned into cheap meals.**

GrocerEZ compares grocery prices across Montreal chains (Maxi, Super C, Walmart, Provigo, Metro, IGA) using prices that shoppers actually paid, not only flyer prices. Its Chef feature turns those prices into meal ideas: swipe on meals, and it tells you what each one costs this week and where to buy the ingredients.

> **Status: getting ready for a family beta.** Accounts, barcode scanning and real price entry work. The database runs in two modes: **demo** (generated fake prices, for development) and **real** (catalogue only: every price comes from a person). Testers get real mode. See [`docs/DEPLOY.md`](docs/DEPLOY.md) and [`docs/TESTERS.md`](docs/TESTERS.md).

| Home | Chef: ingredients | Chef: meals | Product |
|---|---|---|---|
| ![Home](docs/screenshots/1-home.png) | ![Chef ingredient card](docs/screenshots/2-chef-ingredient.png) | ![Chef meal card](docs/screenshots/3-chef-meal.png) | ![Product](docs/screenshots/4-product.png) |

| Recipe | List | Profile |
|---|---|---|
| ![Recipe](docs/screenshots/5-recipe.png) | ![List](docs/screenshots/6-list.png) | ![Profile](docs/screenshots/7-profile.png) |

## Why

Flyer apps (Flipp, Reebee, Kaso) show advertised sale prices. They don't know the regular shelf price you actually pay most weeks, and they don't help you decide what to cook. GrocerEZ differs in three ways:

1. **Every price shows how much to trust it.** Like Glassdoor salaries, each price comes with how many people reported it and how recently ("Reliable · 12 reports · 2 days ago"). A price with a single old report is flagged *Needs confirming*, with a one-tap way to correct it.
2. **Unit prices everywhere.** $/100 g, $/100 ml or $/unit, so a 1 L carton and a 2 L carton can be compared directly.
3. **Chef: meals priced against this week's real prices.** You swipe right or left on meals and the app learns your taste. Each meal shows two prices: what you pay at the till (whole packs) and what it really costs per serving.

## Features

Tabs: **Home · Compare · Scan · Chef · List** (the profile opens from the top-right corner of Home).

| Tab | What it does |
|---|---|
| 🏠 **Home** | **"Saved with GrocerEZ"**: this month and in total. Each item you check off your list records what you paid at the store GrocerEZ picked vs the *average* price across stores (never the most expensive one, so the number isn't inflated). Also: best store for your list, and deals on items you actually buy (deals you can't eat are hidden). |
| 🔍 **Compare** | Bilingual, accent-insensitive search (`oeufs` = `œufs` = `eggs`), category filters, best price and unit price for each product |
| 📷 **Scan** | **Barcode scanner** (expo-camera). Known product → straight to "what's the price?" (the last store is remembered, so a whole cart goes fast). Unknown product → a short form pre-filled from **Open Food Facts** (name, brand, size), where you pick what kind of product it is; allergens and nutrition are fetched by the server, never typed by hand. Search for produce without barcodes. Receipt reading comes next. |
| 👨‍🍳 **Chef** | **3 ideas for you**: type what you feel like ("poulet, rapide") or nothing; Chef picks 3 meals from what's on sale, what's cheap and what you like, and says why. With an AI key (Groq free plan) a model picks and explains from the same pre-filtered, pre-priced list; without one, built-in rules do it. Plus a Tinder-style deck of **meals and ingredients**. New users start with ~8 ingredient cards (like / nope / **never**), then one ingredient every 4 meals. Meals show cost per serving, cost at the store, calories and the cheapest store. *My week* lists the meals you liked and adds their ingredients to your list in one tap. |
| 📝 **List** | One stop vs two stops (shows the savings), totals for every store, quantities, and which recipe each item came from |

**Household** (Profile): add the people you cook for (adult, teen, child), each with their own allergies and diets. Every meal must be safe for everyone at the table, so their allergies and diets are merged into the hard filters. Recipes and shopping quantities are scaled to the household (children count as half a portion), rounded up to whole packs. You also set how many dinners to plan per week; *My week* shows the progress.

**Accounts**: the first launch asks for a first name only and creates a **guest** account (a random token kept in the phone's secure storage; the server stores only its SHA-256 hash). Adding an email + password (scrypt-hashed) keeps the account across phones. Sign out and **delete account** are in the profile; deleting keeps shared prices but makes them anonymous.

**Allergies, diets and nutrition** (Profile):
- **Allergies** use Health Canada's priority allergens and are a **hard filter**: a recipe is hidden if any ingredient contains the allergen *or may contain traces of it*. Product and recipe pages show "Contains / May contain" and always say to check the label.
- **Diets** (vegetarian, vegan, gluten-free, lactose-free) are **computed from the ingredients**, not hand-tagged, so a recipe can't be mislabelled by mistake. A test checks the computed diets against the expected ones.
- **Nutrition per serving** (calories, carbs, sugars, fibre, protein) on every recipe, with **lower-carb (≤ 30 g)** and **lower-sugar (≤ 10 g)** filters. These are information, not medical advice. The app never says a meal is "safe" for diabetes or any other condition, and says so next to the numbers.
- **"Never" ingredients** from Chef are also a hard filter, and survive a taste reset (they can be removed one by one in the profile).

**Product page:** best price now with a *Good / Normal / High* label based on the 90-day range, the price at every store with confidence, sources and age, a 12-week price history, cheaper alternatives (store brands), Nutri-Score, recipes that use the product, and "share a price".

## Architecture

```
mobile/   Expo (React Native + TypeScript, expo-router)  ──HTTP/JSON──►  backend/   FastAPI (Python)
                                                                                  │
                                                                                  ▼
                                                                         PostgreSQL 16
```

- **`backend/app/pricing.py`**: all the pricing logic as pure functions with no database or web code, so it is easy to test. It covers the current price per store, confidence, unit price, the good/normal/high label, history, meal cost and the one-store vs two-store plan.
- **`backend/app/taste.py`**: Chef's taste model. Each recipe has style tags (`cuisine:lebanese`, `protein:chicken`, `time:quick`) plus one `ing:<ingredient>` tag per ingredient. A meal swipe moves its style tags by ±1; an ingredient swipe moves that ingredient's tag by ±1. Recipes are ranked by the sum of their style weights plus half the sum of their ingredient weights, with a small bonus for tags you haven't reacted to yet. Deliberately simple and explainable, not machine learning.
- **`backend/app/dietary.py`**: allergens, traces, diets and nutrition per serving, computed from the ingredient groups, plus the hard filters.
- **`backend/app/picks.py`** + **`llm.py`**: Chef's 3 picks. Blocked meals are removed *before* ranking, so no rule and no AI can suggest them. The AI only sees meal titles, tags and prices (no personal data), may only answer with ids from the list it was given, and any bad answer falls back to the rules. The provider is a config setting (`LLM_PROVIDER`).
- **`backend/app/off.py`**: Open Food Facts lookups (names, sizes, allergens, nutrition per 100 g) with a 4-second timeout; `flyers.py`: CSV import of flyer deals; `household.py`: portions and merged filters; `auth.py`: tokens and password hashing. All pure and unit-tested, except the two network calls, which are mocked in tests.
- **`backend/app/routers/`**: thin HTTP layer (`account`, `products`, `chef`, `users`). `/users/{id}/…` only works with that user's own token.
- **`mobile/lib/`**: API client, types, FR/EN strings and formatting (`4,99 $` in French, `$4.99` in English).

### Data model: why there's no `price` column

```
stores ─┐                                     ingredient_groups (allergens, traces,
        ├─< price_reports >── products ──────────<  nutrition, animal/plant)
users ──┘        (one row per observation:                  │
   │              price, regular|sale, source,              ├─< recipe_ingredients >── recipes
   │              observed_at, valid_until)                 │
   ├─< purchases (paid vs average across stores = savings)──┘
   ├─< swipes / ingredient_swipes / user_taste (Chef)
   └─  allergies[], diets[], never_groups[]
```

Every receipt line, flyer entry, barcode scan or manual entry is **one row** in `price_reports`. The current price is computed from those rows:

- **Sale:** the median of sale reports whose `valid_until` hasn't passed. An expired sale is never used, so the app never says "you overpaid" against a sale that's over.
- **Regular:** the median of the last 30 days of reports, so one typo doesn't move the price. If there are none, the latest report within 90 days is used and marked *stale*.
- **Confidence:** *high* = 5 or more reports with the newest within 7 days; *medium* = 2 or more reports within 21 days; otherwise *low*.

Recipes point at **groups**, not products, so Chef can pick the cheapest product in each group (often the store brand) and the best number of packs.

## Run it locally

**Easiest (any OS, including Windows on Arm): Docker for the backend.**

```bash
docker compose up --build          # PostgreSQL + API, DEMO data (fake prices) loaded on first start
# API: http://localhost:8000   docs: http://localhost:8000/docs
docker compose exec api python -m app.seed   # reset the demo data
```

**App** (needs Node 20+):

```bash
cd mobile
npm install
npx expo start                    # press w for web, or scan the QR code with Expo Go
```

The welcome screen has a **"Voir la démo"** button in development, which signs in as the demo user with fake history. "Commencer" creates a fresh, empty account like a tester would get.

On a real phone there's nothing to configure: the app calls the API on the same computer Expo is running on (port 8000). The phone and computer just need to be on the same Wi-Fi or hotspot. To use a hosted backend instead, set `EXPO_PUBLIC_API_URL` in `mobile/.env` (see `.env.example`).

**Without Docker** (Python 3.11+ and your own PostgreSQL 16):

```bash
cd backend
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
python -m app.seed
uvicorn app.main:app --reload --host 0.0.0.0
```

> Windows on Arm: `psycopg[binary]` has no native ARM64 Windows wheel, so use Docker (above) or an x64 Python.

## Tests

```bash
cd backend && pytest          # 95 tests: pure logic (pricing, taste, dietary, picks, OFF, flyers, auth) + API tests on a real Postgres DB
cd mobile && npm test         # formatting, price input parsing, translations
cd mobile && npm run typecheck
```

CI (GitHub Actions) runs lint, type checks and both test suites on every push.

## Roadmap

- [x] Price model with confidence, unit prices, history and alternatives
- [x] Chef: swipe deck, taste model, meal cost (at the till vs per serving), week plan → list
- [x] List planner: one store vs two stores
- [x] FR/EN throughout
- [x] Smooth UI: Inter font, icons, swipe on the UI thread (Gesture Handler + Reanimated), haptics, skeleton loading, pull-to-refresh
- [x] Ingredient swiping, "never" ingredients, allergies (incl. traces), diets, nutrition per serving
- [x] Savings tracker on Home
- [x] **Chef AI**: 3 picks priced by our engine, explained by an LLM (Groq free plan) with a rules fallback
- [x] Accounts: guest → email/password, per-user data, delete account
- [x] **Barcode scanning** (expo-camera) + Open Food Facts for names, sizes, Nutri-Score, allergens and nutrition
- [x] Flyer deals: admin CSV import (typed from flyers, never scraped)
- [x] Household members (allergies, diets, portions) and dinners per week
- [x] Real mode (no fake data) + deploy guide (Neon + Render) + tester guide
- [x] Installable web version: iPhone "Add to Home Screen" guide, Android install button, camera barcode scanning in the browser
- [ ] Recipes from a recipe API (Spoonacular / TheMealDB) mapped to ingredient groups
- [x] Database migrations (`db/migrations/`, applied on server start)
- [ ] Household: per-person plates, budget per week, pantry ("I already have rice")
- [ ] Halal / kosher (needs product certification data)
- [ ] **Receipt scanning:** on-device OCR (Google ML Kit, free, private) + rules + LLM fallback for bilingual receipt lines, measured on a test set of real receipts
- [ ] User ratings on products ("would buy again")
- [ ] Mascot (placeholder spot already in Chef and empty states)
- [ ] Beta on TestFlight / Play internal testing

## Notes

- Nutrition: scanned products show their own Open Food Facts values; catalogue products still show approximate generic values per ingredient, labelled as such.
- Product data from [Open Food Facts](https://world.openfoodfacts.org) is under the Open Database License.
- Seed recipes are short, common dishes written as placeholder content. The plan is to source recipes from a recipe API (e.g. TheMealDB) and use an LLM only to translate and match ingredients.
- "GrocerEZ" is a working name.

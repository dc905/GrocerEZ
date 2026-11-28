# Putting GrocerEZ online (free)

Testers can't use your laptop's backend, so the API and database need to run on the internet. This guide uses two free services:

| Piece | Service | Why |
|---|---|---|
| Database | **Neon** (Postgres) | Free plan with no expiry date. Render's free Postgres is deleted 30 days after it's created, so it isn't used here. |
| API | **Render** (web service, Docker) | Free, deploys from GitHub on every push. The catch: a free service **goes to sleep after 15 minutes** without traffic, and the next request takes about a minute to wake it. That's fine for a family beta. |

Budget: $0. About 20 minutes the first time.

> Check the current free limits on each site before you start: plans change.

---

## 1. Database: Neon

1. Sign up at **neon.tech** (GitHub login is fine). Create a project named `grocerez`. Pick the region closest to Montreal (US East).
2. On the project dashboard, click **Connect** and copy the connection string. It looks like
   `postgresql://user:password@ep-xxx.us-east-2.aws.neon.tech/neondb?sslmode=require`
3. Keep this string private. It's a password: never paste it in a chat or commit it.

## 2. API: Render

1. Sign up at **render.com** with GitHub and allow it to see the `dc905/grocerez` repo (private repos are OK).
2. **New → Blueprint**, pick the repo. Render reads `render.yaml` and creates `grocerez-api`.
3. It asks for two secrets:
   - `DATABASE_URL`: the Neon string from step 1
   - `GROQ_API_KEY`: your Groq key (or leave empty; Chef then uses its built-in ranking)
4. Click **Apply**. The first build takes a few minutes. On its first start the server creates the tables and loads the **catalogue only** (`SEED_MODE=real`): stores, products and recipes, **no prices and no accounts**. Every price in it will come from real people.
5. Open `https://grocerez-api.onrender.com/health` (your URL is on the service page). You should see `{"ok": true}`. The API docs are at `/docs`.

`render.yaml` also sets `DEMO_LOGIN=0`, so the "demo" sign-in doesn't exist in production.

## 3. Point the app at it

In `mobile/.env` (never committed):

```
EXPO_PUBLIC_API_URL=https://grocerez-api.onrender.com
```

Restart Expo (`npx expo start -c`). The app now talks to the hosted API from anywhere, not only on your Wi-Fi.

## 4. Make yourself an admin

1. In the app: Profile → **Sauvegarder mon compte**, with your email and a password.
2. On Render: your service → **Shell** (or run it locally with `DATABASE_URL` set to the Neon string):
   ```bash
   python -m app.admin make-admin you@example.com
   ```
3. As an admin you can import flyer deals in bulk:
   ```bash
   python -m app.admin import-flyer deals.csv --dry-run   # check first
   python -m app.admin import-flyer deals.csv
   python -m app.admin stats                              # testers, prices, products
   ```
   The CSV format is at the top of `backend/app/flyers.py`. Type deals in from the flyer yourself; don't scrape flyer websites.

## 5. Chef AI (optional)

1. Create a free account at **console.groq.com** → **API Keys** → create a key.
2. Render → your service → **Environment** → set `GROQ_API_KEY`. `LLM_PROVIDER` is already `groq`.
3. Optional: `LLM_MODEL` to choose a model from Groq's current list. If the key is missing, the model is retired or Groq is down, Chef quietly falls back to its own ranking: the app never breaks because of the AI.

Locally with Docker: put `LLM_PROVIDER=groq` and `GROQ_API_KEY=...` in a `.env` file next to `docker-compose.yml`.

## Things to know

- **Resetting production** (`python -m app.seed --real`) deletes every price and account. Don't, unless you mean it.
- **Backups:** Neon keeps a short restore history on the free plan. Before big changes, run `pg_dump "$DATABASE_URL" > backup.sql`.
- **Schema changes:** there is no migration tool yet. `schema.sql` is applied only when the database is empty. Once real testers have data, changes must be written as `ALTER TABLE` statements and run by hand (or we add a migration tool, which is the next backend task anyway).
- **Waking up:** the first request after 15 quiet minutes is slow. A paid Render instance (or a scheduled ping) removes that later.

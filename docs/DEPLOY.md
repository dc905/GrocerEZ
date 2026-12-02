# Putting GrocerEZ online (free)

## Your checklist (about 20 minutes)

1. [ ] **Neon**: create the free database, copy its connection string (section 1).
2. [ ] **Render**: New → Blueprint → this repo. Paste the Neon string as `DATABASE_URL`. Leave `GROQ_API_KEY` empty for now if you don't have one. Click Apply (section 2).
3. [ ] When `grocerez-api` is live, copy its address (like `https://grocerez-api.onrender.com`) into `grocerez-web`'s `EXPO_PUBLIC_API_URL` (Render → grocerez-web → Environment), then **Manual Deploy**.
4. [ ] Open `grocerez-web`'s address on your phone. iPhone: tap **Comment faire** on Home and follow the 3 steps. Android: tap **Installer**.
5. [ ] Make yourself admin (section 4).

Everything below explains each step.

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

## 3. The web version (for iPhones, and anyone without the APK)

The Blueprint also creates **grocerez-web**, a static site built from `mobile/` with `expo export --platform web`. It's free and doesn't fall asleep like the API.

- It needs the API's address at **build** time: set `EXPO_PUBLIC_API_URL` on grocerez-web to your grocerez-api URL, then redeploy. (Changing it later = redeploy again.)
- Camera scanning works in the browser too (iPhone Safari included) because Render serves it over HTTPS. Phones ask for camera permission the first time.
- On Home, iPhone visitors see a card that walks them through **Share → Sur l'écran d'accueil → Ajouter**. Android Chrome shows a real **Installer** button. Once installed, the app opens full screen with its own icon.

## 3b. Point the phone app (Expo Go / APK) at it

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
- **Schema changes:** each one ships as a file in `backend/db/migrations/`, applied automatically when the server starts, so testers' data is kept. `python -m app.migrate --status` lists them.
- **Waking up:** the first request after 15 quiet minutes is slow. A paid Render instance (or a scheduled ping) removes that later.

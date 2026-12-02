# Getting GrocerEZ onto testers' phones

First the backend must be online (`docs/DEPLOY.md`). Then pick a way to install the app.

## Why not just Expo Go?

Expo Go is perfect for **you** while coding. But since May 2026, Expo Go only opens published updates of projects **you own** (or your Expo organization owns). Your mom can't open your project in her own Expo Go. Testers need a real build of the app.

## Option A: Android, an APK link (free, fastest)

1. Install the EAS command-line tool and log in (free Expo account):
   ```bash
   npm install -g eas-cli
   eas login
   ```
2. In `mobile/eas.json`, replace the `EXPO_PUBLIC_API_URL` placeholder in the `preview` profile with your Render URL.
3. Build:
   ```bash
   cd mobile
   eas build --platform android --profile preview
   ```
   The build runs on Expo's servers (the free plan has a monthly build limit). It ends with a link and a QR code.
4. Send the link to testers. On their phone: open it → download → allow "install unknown apps" → install.

The real camera barcode scanner works in this build. Receipt reading (ML Kit) will need this kind of build too.

## Option B: iPhone

Apple doesn't allow installing an app from a link the way Android does. Two choices:

- **TestFlight** (best): needs a paid Apple Developer membership. Then `eas build --platform ios --profile production` and `eas submit --platform ios`. Testers install the free TestFlight app and get your invite by email. The first build for external testers goes through a short Apple review.
- **Ad hoc build**: also needs the Apple Developer membership, plus each iPhone registered in advance (`eas device:create`). Fine for 3–4 family phones.

Until then, iPhone testers can use Option C.

## Option C: the web version (free, works on any phone today) ⭐ for iPhones

Send testers the **grocerez-web** link (set up in `docs/DEPLOY.md`, section 3). Everything works there, including the camera barcode scanner.

- **iPhone:** the Home screen shows "Mets GrocerEZ sur ton téléphone" → **Comment faire** → a 3-step guide (Share → Sur l'écran d'accueil → Ajouter). After that it opens like an app, full screen, with its own icon.
- **Android:** the same card has an **Installer** button (Chrome's own install).
- "Plus tard" hides the card for a week. It never shows once the app is installed.

## What to tell testers

> Salut ! Voici GrocerEZ, l'app que je construis : [lien]. Sur iPhone, ouvre-le dans Safari et touche « Comment faire » pour l'ajouter à ton écran d'accueil. Écris ton prénom pour commencer (pas besoin de courriel). Quand tu fais l'épicerie, scanne 4-5 produits et entre le prix que tu vois sur l'étiquette : c'est ce qui rend l'app utile pour tout le monde. Dis-moi ce qui est mêlant ou brisé !

- Their account starts as a **guest** on that phone. To keep it if they change phones: Profile → *Sauvegarder mon compte*.
- Prices are shared **without their name**.
- Profile → *Supprimer mon compte* deletes everything personal.

## Watching how it goes

```bash
python -m app.admin stats    # with DATABASE_URL pointing at production
```

shows accounts, prices shared (and in the last 7 days) and how many products have at least one price.

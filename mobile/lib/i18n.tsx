import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { api } from './api';
import { APP_NAME } from './brand';
import { useSession } from './session';
import type { Lang } from './types';

// Every string the user sees, in both languages. French first: Montreal is a French-first city.
const STRINGS = {
  // Tabs
  tabHome: ['Accueil', 'Home'],
  tabChef: ['Chef', 'Chef'],
  tabScan: ['Scanner', 'Scan'],
  tabCompare: ['Comparer', 'Compare'],
  tabList: ['Liste', 'List'],

  // Common
  loading: ['Chargement…', 'Loading…'],
  retry: ['Réessayer', 'Try again'],
  errorTitle: ['Impossible de joindre le serveur', 'Can’t reach the server'],
  errorHint: [
    'Le backend roule-t-il ? Vérifie EXPO_PUBLIC_API_URL.',
    'Is the backend running? Check EXPO_PUBLIC_API_URL.',
  ],
  sale: ['Spécial', 'Sale'],
  until: ['jusqu’à', 'until'],
  save: ['Économisez', 'Save'],
  cancel: ['Annuler', 'Cancel'],
  done: ['OK', 'Done'],
  at: ['chez', 'at'],

  // Home
  hello: ['Bonjour', 'Hi'],
  homeSubtitle: ['Voici ta semaine en épicerie.', 'Here’s your grocery week.'],
  basketTitle: ['Meilleur endroit pour ta liste', 'Best store for your list'],
  basketEmpty: ['Ajoute des articles à ta liste pour voir où acheter.', 'Add items to your list to see where to shop.'],
  items: ['articles', 'items'],
  orSplit: ['ou en deux arrêts', 'or split it'],
  worthIt: ['ça vaut le détour', 'worth the extra stop'],
  notWorthIt: ['pas assez pour un 2e arrêt', 'not worth a second stop'],
  dealsForYou: ['Spéciaux sur tes articles', 'Deals on your items'],
  dealsPopular: ['Autres spéciaux populaires', 'Other popular deals'],
  dealsNone: ['Aucun spécial sur tes articles cette semaine.', 'No deals on your items this week.'],
  statsLine: [
    '{n} prix partagés par la communauté ces 30 derniers jours',
    '{n} prices shared by the community in the last 30 days',
  ],
  openChef: ['Pas d’idée pour souper ? Demande au Chef', 'No idea for dinner? Ask the Chef'],

  // Profile
  profile: ['Profil', 'Profile'],
  language: ['Langue', 'Language'],
  diet: ['Régime alimentaire', 'Diet'],

  favouriteStores: ['Épiceries préférées', 'Favourite stores'],
  yourTaste: ['Tes goûts (appris du Chef)', 'Your taste (learned by Chef)'],
  likes: ['Tu aimes', 'You like'],
  dislikes: ['Moins pour toi', 'Not for you'],
  tasteEmpty: [
    'Glisse quelques repas dans Chef pour qu’on apprenne tes goûts.',
    'Swipe a few meals in Chef so we can learn your taste.',
  ],
  resetTaste: ['Réinitialiser mes goûts', 'Reset my taste'],
  contributions: ['Prix partagés', 'Prices shared'],
  mealsLiked: ['Repas aimés', 'Meals liked'],
  receiptsSoon: ['Historique de reçus et dépenses — bientôt', 'Receipt history and spending — coming soon'],

  // Chef
  chefDiscover: ['Découvrir', 'Discover'],
  chefWeek: ['Ma semaine', 'My week'],
  perServing: ['/ portion', '/ serving'],
  toBuy: ['à l’épicerie', 'at the store'],
  servings: ['portions', 'servings'],
  cheapestAt: ['Moins cher chez', 'Cheapest at'],
  deckEmpty: [
    'Tu as tout vu ! Réinitialise tes goûts dans le profil pour recommencer.',
    'You’ve seen everything! Reset your taste in your profile to start over.',
  ],
  swipeHint: ['Glisse à droite si ça te tente, à gauche sinon', 'Swipe right if it looks good, left if not'],
  weekEmpty: [
    'Aucun repas pour cette semaine. Glisse à droite dans Découvrir.',
    'No meals this week yet. Swipe right in Discover.',
  ],
  weekTotal: ['Total à l’épicerie', 'Total at the store'],
  addToList: ['Ajouter à ma liste', 'Add to my list'],
  addedToList: ['Ajouté à ta liste ✓', 'Added to your list ✓'],
  remove: ['Retirer', 'Remove'],
  ingredients: ['Ingrédients', 'Ingredients'],
  pantry: ['tu en as sûrement', 'you probably have it'],
  steps: ['Étapes', 'Steps'],
  whereToBuy: ['Tout acheter au même endroit', 'Buy everything in one store'],
  twoPrices: [
    'À l’épicerie = ce que tu paies à la caisse (paquets entiers). Par portion = ce que le repas coûte vraiment.',
    'At the store = what you pay at the till (whole packs). Per serving = what the meal really costs.',
  ],
  iLikeIt: ['Ça me tente', 'I want this'],

  // Compare
  searchPlaceholder: ['Chercher un produit (ex. œufs, lait)', 'Search a product (e.g. eggs, milk)'],
  all: ['Tout', 'All'],
  noResults: ['Aucun produit trouvé.', 'No products found.'],
  storesCount: ['{n} épiceries', '{n} stores'],

  // Product
  bestNow: ['Meilleur prix maintenant', 'Best price now'],
  labelGood: ['Bon prix', 'Good price'],
  labelNormal: ['Prix normal', 'Normal price'],
  labelHigh: ['Prix élevé', 'High price'],
  range90: ['Sur 90 jours : de {lo} à {hi}', 'Last 90 days: {lo} to {hi}'],
  pricesByStore: ['Prix par épicerie', 'Prices by store'],
  reports: ['{n} signalements', '{n} reports'],
  report1: ['1 signalement', '1 report'],
  confidenceHigh: ['Fiable', 'Reliable'],
  confidenceMedium: ['Assez fiable', 'Fairly reliable'],
  confidenceLow: ['À confirmer', 'Needs confirming'],
  stale: ['ancien', 'old'],
  confirmPrice: ['Confirmer ou corriger ce prix', 'Confirm or correct this price'],
  notTracked: ['Pas encore de prix chez : {stores}', 'No price yet at: {stores}'],
  history: ['Historique (meilleur prix par semaine)', 'History (best price per week)'],
  alternatives: ['Alternatives moins chères', 'Cheaper alternatives'],
  usedIn: ['Utilisé dans ces recettes', 'Used in these recipes'],
  nutrition: ['Nutri-Score', 'Nutri-Score'],
  nutritionSource: ['Valeurs approximatives pour ce type de produit', 'Approximate values for this kind of product'],
  communityLine: [
    '{n} prix partagés pour ce produit ces 30 derniers jours',
    '{n} prices shared for this product in the last 30 days',
  ],
  storeBrand: ['Marque maison', 'Store brand'],

  // Report price
  reportTitle: ['Partager un prix', 'Share a price'],
  reportHint: ['Tu es en magasin ? Entre le prix sur l’étiquette.', 'In the store? Enter the shelf price.'],
  price: ['Prix', 'Price'],
  isSale: ['C’est un spécial', 'It’s on sale'],
  send: ['Envoyer', 'Send'],
  thanks: ['Merci ! Le prix est à jour.', 'Thanks! The price is updated.'],
  invalidPrice: ['Entre un prix valide, ex. 4,99', 'Enter a valid price, e.g. 4.99'],
  pickStore: ['Choisis une épicerie', 'Pick a store'],

  // Scan
  scanTitle: ['Scanner', 'Scan'],
  scanReceipt: ['Reçu', 'Receipt'],
  scanBarcode: ['Code-barres', 'Barcode'],
  scanReceiptText: [
    'Prends ton reçu en photo : on lit chaque ligne (FR/EN), tu confirmes, et on te montre où c’était moins cher.',
    'Take a photo of your receipt: we read every line (FR/EN), you confirm, and we show you where it was cheaper.',
  ],
  scanBarcodeText: [
    'Scanne un produit en magasin pour voir son prix partout. S’il manque un prix, tu peux l’ajouter.',
    'Scan a product in the store to see its price everywhere. If a price is missing, you can add it.',
  ],
  comingNext: ['Bientôt', 'Coming soon'],
  meanwhile: ['En attendant : partage un prix à la main', 'Meanwhile: share a price by hand'],
  pickProduct: ['Choisis un produit', 'Pick a product'],

  // List
  listTitle: ['Ma liste', 'My list'],
  listEmpty: [
    'Ta liste est vide. Ajoute des articles ou un repas du Chef.',
    'Your list is empty. Add items or a meal from Chef.',
  ],
  addItem: ['+ Ajouter un article', '+ Add an item'],
  oneStop: ['Un seul arrêt', 'One stop'],
  twoStops: ['Deux arrêts', 'Two stops'],
  youSave: ['tu économises {x}', 'you save {x}'],
  missingEverywhere: ['Sans prix pour l’instant : {items}', 'No price yet for: {items}'],
  fromRecipe: ['pour {r}', 'for {r}'],
  allStores: ['Total par épicerie', 'Total by store'],
  checked: ['Dans le panier', 'In the cart'],
  // Savings (Home)
  savedTitle: ['Économisé avec {app}', 'Saved with {app}'],
  savedThisMonth: ['ce mois-ci', 'this month'],
  savedTotal: ['au total', 'in total'],
  savedPurchases: ['{n} achats suivis', '{n} purchases tracked'],
  savedHow: [
    'Comparé au prix moyen des épiceries pour chaque article coché dans ta liste.',
    'Compared with the average store price for each item you check off your list.',
  ],
  savedEmpty: [
    'Coche les articles de ta liste en magasin pour voir tes économies.',
    'Check items off your list in the store to see your savings.',
  ],
  seeAll: ['Tout voir', 'See all'],

  // Chef: ingredient cards
  ingredientQuestion: ['Tu aimes cet ingrédient ?', 'Do you like this ingredient?'],
  ingredientUsedIn: ['dans {n} recettes', 'in {n} recipes'],
  never: ['Jamais', 'Never'],
  neverHint: ['« Jamais » le retire de toutes les recettes.', '“Never” removes it from every recipe.'],
  like: ['J’aime', 'Like'],
  nope: ['Bof', 'Nope'],
  onboardingTitle: ['Apprenons tes goûts', 'Let’s learn your taste'],

  // Allergies & diets
  allergies: ['Allergies', 'Allergies'],
  allergiesHint: [
    'Les recettes qui contiennent ces aliments, ou qui peuvent en contenir des traces, sont cachées.',
    'Recipes that contain these foods, or may contain traces of them, are hidden.',
  ],
  neverIngredients: ['Ingrédients « jamais »', '“Never” ingredients'],
  neverEmpty: [
    'Aucun. Choisis « Jamais » sur une carte ingrédient dans Chef.',
    'None. Tap “Never” on an ingredient card in Chef.',
  ],
  nutritionGoals: ['Nutrition', 'Nutrition'],
  notMedical: [
    'Valeurs nutritives approximatives, à titre d’information seulement. Ce n’est pas un avis médical : pour le diabète ou une autre condition, suis les conseils de ton professionnel de la santé.',
    'Approximate nutrition values, for information only. This isn’t medical advice: for diabetes or any other condition, follow your health professional’s advice.',
  ],
  checkLabel: ['Vérifie toujours l’étiquette.', 'Always check the label.'],
  contains: ['Contient', 'Contains'],
  mayContain: ['Peut contenir', 'May contain'],
  nutritionPerServing: ['Nutrition par portion', 'Nutrition per serving'],
  nutritionPer100: ['Nutrition pour 100 {u}', 'Nutrition per 100 {u}'],
  nutritionPerUnit: ['Nutrition par unité', 'Nutrition per unit'],
  kcal: ['Calories', 'Calories'],
  carbs: ['Glucides', 'Carbs'],
  sugars: ['Sucres', 'Sugars'],
  fibre: ['Fibres', 'Fibre'],
  protein: ['Protéines', 'Protein'],
  blockedTitle: ['Attention : ce repas ne respecte pas ton profil', 'Heads up: this meal doesn’t fit your profile'],
  productAllergyWarning: [
    'Contient un aliment de ta liste d’allergies : {a}',
    'Contains something on your allergy list: {a}',
  ],

  cheaperAt: ['ou {price} chez {store}', 'or {price} at {store}'],
  sourceReceipt: ['reçu', 'receipt'],
  sourceFlyer: ['circulaire', 'flyer'],
  sourceScan: ['scan', 'scan'],
  sourceManual: ['entré à la main', 'entered by hand'],

  // Welcome / account
  welcomeTitle: ['Bienvenue sur {app}', 'Welcome to {app}'],
  welcomeTagline: [
    'Les vrais prix d’épicerie à Montréal, partagés par des gens comme toi. Et des repas pas chers avec.',
    'Real Montreal grocery prices, shared by people like you. Plus cheap meals to go with them.',
  ],
  yourName: ['Ton prénom', 'Your first name'],
  start: ['Commencer', 'Get started'],
  haveAccount: ['J’ai déjà un compte', 'I already have an account'],
  email: ['Courriel', 'Email'],
  password: ['Mot de passe', 'Password'],
  signIn: ['Se connecter', 'Sign in'],
  demoLogin: ['Voir la démo (faux prix)', 'See the demo (fake prices)'],
  welcomePrivacy: [
    'Pas besoin de courriel pour essayer. Les prix que tu entres sont partagés sans ton nom.',
    'No email needed to try it. Prices you enter are shared without your name.',
  ],
  badCredentials: ['Courriel ou mot de passe incorrect.', 'Wrong email or password.'],
  nameRequired: ['Écris ton prénom pour commencer.', 'Type your first name to start.'],
  account: ['Compte', 'Account'],
  guestAccount: [
    'Compte invité : il existe seulement sur ce téléphone. Ajoute un courriel pour le garder si tu changes de téléphone.',
    'Guest account: it only lives on this phone. Add an email to keep it if you change phones.',
  ],
  saveAccount: ['Sauvegarder mon compte', 'Save my account'],
  signedInAs: ['Connecté : {email}', 'Signed in: {email}'],
  signOut: ['Se déconnecter', 'Sign out'],
  signOutGuest: [
    'Sans courriel, ce compte invité sera perdu. Se déconnecter quand même ?',
    'Without an email, this guest account will be lost. Sign out anyway?',
  ],
  deleteAccount: ['Supprimer mon compte', 'Delete my account'],
  deleteConfirm: [
    'Tout sera effacé (liste, goûts, foyer). Les prix partagés restent, mais anonymes. Continuer ?',
    'Everything will be erased (list, tastes, household). Shared prices stay, but anonymous. Continue?',
  ],
  confirm: ['Confirmer', 'Confirm'],
  emailTaken: ['Ce courriel est déjà utilisé.', 'That email is already used.'],
  passwordTooShort: ['Au moins 8 caractères.', 'At least 8 characters.'],
  invalidEmail: ['Courriel invalide.', 'Invalid email.'],

  // Household
  household: ['Mon foyer', 'My household'],
  householdHint: [
    'Les allergies et régimes de chacun s’appliquent à tous les repas. Les quantités suivent le nombre de portions.',
    'Everyone’s allergies and diets apply to every meal. Quantities follow the number of portions.',
  ],
  you: ['Toi', 'You'],
  addMember: ['Ajouter une personne', 'Add someone'],
  memberName: ['Prénom', 'First name'],
  kindAdult: ['Adulte', 'Adult'],
  kindTeen: ['Ado', 'Teen'],
  kindChild: ['Enfant', 'Child'],
  cookingFor: ['Recettes pour {n} portion(s)', 'Recipes for {n} serving(s)'],
  mealsPerWeek: ['Soupers planifiés par semaine', 'Dinners planned per week'],
  edit: ['Modifier', 'Edit'],
  saveButton: ['Enregistrer', 'Save'],

  // Scan
  scanAim: ['Vise le code-barres d’un produit', 'Point at a product barcode'],
  cameraPermission: [
    '{app} utilise la caméra seulement pour lire les codes-barres. Aucune photo n’est envoyée.',
    '{app} only uses the camera to read barcodes. No photo is sent.',
  ],
  allowCamera: ['Autoriser la caméra', 'Allow the camera'],
  typeBarcode: ['ou tape les chiffres du code-barres', 'or type the barcode digits'],
  lookUp: ['Chercher', 'Look up'],
  scanAgain: ['Scanner un autre', 'Scan another'],
  notFoundTitle: ['Produit inconnu', 'Unknown product'],
  notFoundText: [
    'Personne ne l’a encore ajouté. Ajoute-le : tu seras le premier !',
    'Nobody has added it yet. Add it and be the first!',
  ],
  offFoundText: [
    'Trouvé dans Open Food Facts. Vérifie les infos, puis entre le prix.',
    'Found in Open Food Facts. Check the details, then enter the price.',
  ],
  addThisProduct: ['Ajouter ce produit', 'Add this product'],
  addPrice: ['Entrer le prix', 'Enter the price'],
  receiptNote: [
    'La lecture des reçus demande une version de l’app installée (pas Expo Go). Elle arrive après le code-barres.',
    'Reading receipts needs an installed build of the app (not Expo Go). It comes after barcodes.',
  ],
  orSearch: ['Ou cherche un produit', 'Or search for a product'],
  webNoCamera: [
    'Ce navigateur ne donne pas accès à la caméra : tape le code-barres.',
    'This browser doesn’t give access to the camera: type the barcode.',
  ],
  badBarcode: ['Ce n’est pas un code-barres de produit.', 'That isn’t a product barcode.'],

  // New product
  newProduct: ['Nouveau produit', 'New product'],
  productNameFr: ['Nom (comme sur l’emballage)', 'Name (as on the package)'],
  brand: ['Marque', 'Brand'],
  size: ['Format', 'Size'],
  unitUnits: ['unités', 'units'],
  whatIsIt: ['C’est quoi ?', 'What is it?'],
  whatIsItHint: [
    'Ça permet de le comparer avec les produits semblables et de l’utiliser dans les recettes.',
    'This lets the app compare it with similar products and use it in recipes.',
  ],
  noneOfThese: ['Autre chose', 'Something else'],
  fromOff: ['Allergènes et nutrition : Open Food Facts', 'Allergens and nutrition: Open Food Facts'],
  createAndPrice: ['Ajouter et entrer le prix', 'Add it and enter the price'],
  fillRequired: ['Il manque le nom ou le format.', 'The name or size is missing.'],

  // Chef picks
  picksTitle: ['3 idées pour toi', '3 ideas for you'],
  chefIdeas: ['Idées', 'Ideas'],
  picksPlaceholder: ['Envie de… (poulet, rapide, pas cher)', 'Craving… (chicken, quick, cheap)'],
  picksAi: ['Choisi par l’IA à partir des vrais prix', 'Picked by AI from real prices'],
  picksRules: ['Choisi selon les spéciaux, le prix et tes goûts', 'Picked from deals, price and your taste'],
  reasonOnSale: ['{item} en spécial chez {store}', '{item} on sale at {store}'],
  reasonCheap: ['Seulement {price} par portion', 'Only {price} per serving'],
  reasonTaste: ['Ça ressemble à ce que tu aimes', 'Looks like what you like'],
  reasonQuick: ['Prêt en {minutes} min', 'Ready in {minutes} min'],
  reasonAsked: ['Ce que tu as demandé', 'What you asked for'],
  reasonNew: ['À essayer', 'Worth a try'],
  addToWeek: ['Ajouter à ma semaine', 'Add to my week'],
  addedToWeek: ['Dans ma semaine', 'In my week'],
  pricesIncomplete: ['Prix à compléter', 'Prices incomplete'],
  weekProgress: ['{planned} / {target} soupers cette semaine', '{planned} / {target} dinners this week'],
  forServings: ['pour {n}', 'for {n}'],

  // Product page
  allergensUnknown: [
    'Pas d’info sur les allergènes pour ce produit : lis l’étiquette.',
    'No allergen info for this product: read the label.',
  ],
  nutritionFromProduct: ['Valeurs du produit (Open Food Facts)', 'This product’s values (Open Food Facts)'],
  noPriceYet: ['Pas encore de prix. Tu l’as vu en magasin ?', 'No price yet. Seen it in a store?'],

  // Install the web version
  installTitle: ['Mets {app} sur ton téléphone', 'Put {app} on your phone'],
  installText: [
    'Une icône sur ton écran d’accueil, en plein écran, comme une vraie app. Gratuit.',
    'An icon on your home screen, full screen, like a real app. Free.',
  ],
  installHow: ['Comment faire', 'Show me how'],
  installNow: ['Installer', 'Install'],
  later: ['Plus tard', 'Later'],
  gotIt: ['Compris', 'Got it'],
  installGuideTitle: ['Ajouter {app} à ton écran d’accueil', 'Add {app} to your home screen'],
  installOpenSafari: [
    'Pour le meilleur résultat, ouvre ce lien dans Safari, puis suis ces étapes.',
    'For the best result, open this link in Safari, then follow these steps.',
  ],
  installStep1: ['Touche Partager', 'Tap Share'],
  installStep1Text: [
    'Le carré avec une flèche vers le haut, en bas de Safari (ou dans le menu ⋯).',
    'The square with an arrow pointing up, at the bottom of Safari (or in the ⋯ menu).',
  ],
  installStep2: ['Sur l’écran d’accueil', 'Add to Home Screen'],
  installStep2Text: [
    'Fais défiler la liste vers le bas si tu ne le vois pas.',
    'Scroll down the list if you don’t see it.',
  ],
  installStep3: ['Touche Ajouter', 'Tap Add'],
  installStep3Text: [
    'En haut à droite. L’icône apparaît sur ton écran d’accueil.',
    'Top right. The icon appears on your home screen.',
  ],

  // Web camera scanner
  openCamera: ['Ouvrir la caméra', 'Open the camera'],
  closeCamera: ['Fermer la caméra', 'Close the camera'],
  cameraBlocked: [
    'Caméra non disponible. Autorise-la dans les réglages du navigateur, ou tape le code-barres.',
    'Camera not available. Allow it in your browser settings, or type the barcode.',
  ],
} as const;

// Allergen / diet labels (keys match backend/app/dietary.py)
const ALLERGEN_LABELS: Record<string, [string, string]> = {
  peanuts: ['Arachides', 'Peanuts'],
  'tree-nuts': ['Noix', 'Tree nuts'],
  sesame: ['Sésame', 'Sesame'],
  milk: ['Lait', 'Milk'],
  eggs: ['Œufs', 'Eggs'],
  fish: ['Poisson', 'Fish'],
  shellfish: ['Fruits de mer', 'Shellfish'],
  soy: ['Soya', 'Soy'],
  wheat: ['Blé / gluten', 'Wheat / gluten'],
  mustard: ['Moutarde', 'Mustard'],
  sulphites: ['Sulfites', 'Sulphites'],
};

const DIET_LABELS: Record<string, [string, string]> = {
  vegetarian: ['Végétarien', 'Vegetarian'],
  vegan: ['Végane', 'Vegan'],
  'gluten-free': ['Sans gluten', 'Gluten-free'],
  'lactose-free': ['Sans lactose', 'Lactose-free'],
  'low-carb': ['Moins de glucides', 'Lower carb'],
  'low-sugar': ['Moins de sucre', 'Lower sugar'],
};

export function allergenLabel(key: string, lang: Lang): string {
  const l = ALLERGEN_LABELS[key];
  return l ? l[lang === 'fr' ? 0 : 1] : key;
}

export function dietLabel(key: string, lang: Lang): string {
  const l = DIET_LABELS[key];
  return l ? l[lang === 'fr' ? 0 : 1] : key;
}

export type StringKey = keyof typeof STRINGS;

export function translate(lang: Lang, key: StringKey, vars?: Record<string, string | number>): string {
  let s: string = STRINGS[key][lang === 'fr' ? 0 : 1];
  for (const [k, v] of Object.entries({ app: APP_NAME, ...vars })) s = s.split(`{${k}}`).join(String(v));
  return s;
}

interface LangContextValue {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (key: StringKey, vars?: Record<string, string | number>) => string;
}

const LangContext = createContext<LangContextValue | null>(null);

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>('fr');
  const { user } = useSession();

  // The language lives in the user's profile on the server.
  useEffect(() => {
    if (user) setLangState(user.lang);
  }, [user]);

  const setLang = useCallback(
    (l: Lang) => {
      setLangState(l);
      if (user) api.updateProfile({ lang: l }).catch(() => {});
    },
    [user],
  );

  const value = useMemo<LangContextValue>(
    () => ({ lang, setLang, t: (key, vars) => translate(lang, key, vars) }),
    [lang, setLang],
  );
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export function useLang(): LangContextValue {
  const ctx = useContext(LangContext);
  if (!ctx) throw new Error('useLang must be used inside <LangProvider>');
  return ctx;
}

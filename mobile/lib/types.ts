// Shapes returned by the GrocerEZ API (backend/app/routers).

export type Lang = 'fr' | 'en';
export type Confidence = 'high' | 'medium' | 'low';

export interface Store {
  id: number;
  slug: string;
  name: string;
  color: string;
}

export interface StorePrice {
  store_id: number;
  store_name: string;
  store_color: string;
  price_cents: number;
  regular_cents: number | null;
  savings_cents: number;
  kind: 'regular' | 'sale';
  valid_until: string | null;
  unit_price_cents: number;
  unit_label: string;
  report_count: number;
  last_seen: string;
  sources: string[];
  confidence: Confidence;
  stale: boolean;
}

export interface ProductSummary {
  id: number;
  slug: string;
  group_slug: string;
  name_en: string;
  name_fr: string;
  brand: string;
  category: string;
  emoji: string;
  size_value: number;
  size_unit: 'g' | 'ml' | 'unit';
  store_brand: boolean;
  store_count: number;
  best: StorePrice | null;
}

export interface HistoryPoint {
  week_end: string;
  by_store: Record<string, number>;
  best_cents: number | null;
}

export interface RecipeRef {
  id: number;
  slug: string;
  title_en: string;
  title_fr: string;
  emoji: string;
}

export interface ProductDetail {
  product: ProductSummary & { barcode: string | null; nutriscore: string | null };
  label: 'good' | 'normal' | 'high';
  range_90d: { low_cents: number; high_cents: number } | null;
  by_store: StorePrice[];
  missing_stores: string[];
  reports_30d: number;
  history: HistoryPoint[];
  alternatives: ProductSummary[];
  used_in: RecipeRef[];
  group: {
    slug: string;
    allergens: string[];
    traces: string[];
    animal: string | null;
    nutrition_basis: 'g' | 'ml' | 'unit';
    nutrition: Nutrition;
  };
}

export interface Nutrition {
  kcal: number;
  carbs_g: number;
  sugars_g: number;
  fibre_g: number;
  protein_g: number;
}

export interface RecipeCard extends RecipeRef {
  diets: string[];
  allergens: string[];
  traces: string[];
  nutrition_per_serving: Nutrition;
  /** e.g. "allergy:milk", "diet:vegan", "never:tofu" — empty when the meal is fine for you */
  blocked_reasons: string[];
  minutes: number;
  servings: number;
  tags: string[];
  cost_to_buy_cents: number;
  cost_per_serving_cents: number;
  coverage: number;
  best_store: { store_id: number; store_name: string; total_cents: number } | null;
  ingredient_count: number;
}

export interface RecipeLine {
  group_slug: string;
  name_en: string;
  name_fr: string;
  emoji: string;
  quantity: number;
  unit: string | null;
  pantry: boolean;
  product_id: number | null;
  product_brand: string | null;
  product_name_en: string | null;
  product_name_fr: string | null;
  store_id: number | null;
  store_name: string | null;
  on_sale: boolean;
  packs: number;
  cost_to_buy_cents: number;
  cost_used_cents: number;
}

export interface RecipeDetail extends RecipeCard {
  steps_en: string[];
  steps_fr: string[];
  lines: RecipeLine[];
  store_totals: { store_id: number; store_name: string; total_cents: number }[];
}

export interface GroupName {
  name_en: string;
  name_fr: string;
  emoji: string;
}

export interface Taste {
  likes: string[];
  dislikes: string[];
  /** display names for "ing:<group>" tags */
  names: Record<string, GroupName>;
}

export interface IngredientCard extends GroupName {
  group_slug: string;
  recipe_count: number;
}

export type DeckItem = { kind: 'meal'; recipe: RecipeCard } | { kind: 'ingredient'; ingredient: IngredientCard };
export type IngredientVerdict = 'like' | 'dislike' | 'never';

export interface WeekPlan {
  meals: RecipeCard[];
  total_to_buy_cents: number;
  taste: Taste;
}

export interface StoreTotal {
  store_id: number;
  store_name: string;
  total_cents: number;
}

export interface ListPlan {
  best_store: StoreTotal | null;
  best_pair: { stores: string[]; store_ids: number[]; total_cents: number } | null;
  pair_savings_cents: number;
  recommend_pair: boolean;
  min_savings_for_second_stop_cents: number;
  single_store_totals: StoreTotal[];
  missing_everywhere: string[];
}

export interface ListItem {
  id: number;
  group_slug: string;
  name_en: string;
  name_fr: string;
  emoji: string;
  quantity: number;
  checked: boolean;
  recipe_title_en: string | null;
  recipe_title_fr: string | null;
  best: { store_id: number; store_name: string; price_cents: number; product_id: number; on_sale: boolean } | null;
  plan_store: { store_id: number; store_name: string; price_cents: number; on_sale: boolean } | null;
}

export interface ShoppingList {
  items: ListItem[];
  plan: ListPlan;
}

export interface Group {
  group_slug: string;
  name_en: string;
  name_fr: string;
  emoji: string;
  category: string;
}

export interface Deal {
  product: ProductSummary;
  deal: StorePrice;
  yours: boolean;
  savings_pct: number;
}

export interface Home {
  user: { id: number; display_name: string; lang: Lang };
  deals: Deal[];
  basket: ListPlan;
  savings: { total_cents: number; month_cents: number; purchases: number; since: string | null };
  list_count: number;
  stats: { products_tracked: number; price_reports_30d: number };
}

export interface Profile {
  id: number;
  display_name: string;
  lang: Lang;
  neighbourhood: string | null;
  allergies: string[];
  diets: string[];
  never_groups: string[];
  never_names: Record<string, GroupName>;
  options: { allergies: string[]; diets: string[] };
  thresholds: { low_carb_max_g: number; low_sugar_max_g: number };
  favourite_store_ids: number[];
  contributions: number;
  swipes: { liked: number; total: number };
  taste: Taste;
}

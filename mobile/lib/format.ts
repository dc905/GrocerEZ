import type { Lang } from './types';

/** 499 -> "4,99 $" (fr) or "$4.99" (en). Quebec writes the $ after the amount in French. */
export function money(cents: number, lang: Lang): string {
  const negative = cents < 0;
  const abs = Math.abs(Math.round(cents));
  const dollars = Math.floor(abs / 100);
  const rest = String(abs % 100).padStart(2, '0');
  const sign = negative ? '-' : '';
  return lang === 'fr' ? `${sign}${dollars},${rest} $` : `${sign}$${dollars}.${rest}`;
}

/** Unit price from the API (cents per 100 g / 100 ml / unit). */
export function unitPrice(cents: number, label: string, lang: Lang): string {
  const pretty = label === 'unit' ? (lang === 'fr' ? 'unité' : 'unit') : label.replace(/^100/, '100 ');
  return `${money(cents, lang)}/${pretty}`;
}

/** "2 days ago" / "il y a 2 j" */
export function timeAgo(iso: string, lang: Lang, now: Date = new Date()): string {
  const minutes = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 60000));
  if (minutes < 1) return lang === 'fr' ? 'à l’instant' : 'just now';
  if (minutes < 60) return lang === 'fr' ? `il y a ${minutes} min` : `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return lang === 'fr' ? `il y a ${hours} h` : `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days === 1) return lang === 'fr' ? 'hier' : 'yesterday';
  return lang === 'fr' ? `il y a ${days} j` : `${days}d ago`;
}

/** "2026-11-25" -> "Wed" / "mer." (sale end dates are always within the week) */
export function weekday(isoDate: string, lang: Lang): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const day = new Date(y, m - 1, d).getDay();
  const fr = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
  const en = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return (lang === 'fr' ? fr : en)[day];
}

/** Quantity in a recipe, e.g. 300 g, 1.5 L, 2 */
export function quantity(q: number, unit: string | null): string {
  const n = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(1).replace(/\.0$/, ''));
  if (unit === 'g') return q >= 1000 ? `${n(q / 1000)} kg` : `${n(q)} g`;
  if (unit === 'ml') return q >= 1000 ? `${n(q / 1000)} L` : `${n(q)} ml`;
  return `× ${n(q)}`;
}

export function productName(p: { name_en: string; name_fr: string }, lang: Lang): string {
  return lang === 'fr' ? p.name_fr : p.name_en;
}

export function recipeTitle(r: { title_en: string; title_fr: string }, lang: Lang): string {
  return lang === 'fr' ? r.title_fr : r.title_en;
}

const TAGS: Record<string, [string, string]> = {
  'cuisine:lebanese': ['Libanais', 'Lebanese'],
  'cuisine:middle-eastern': ['Moyen-Orient', 'Middle Eastern'],
  'cuisine:italian': ['Italien', 'Italian'],
  'cuisine:asian': ['Asiatique', 'Asian'],
  'cuisine:mexican': ['Mexicain', 'Mexican'],
  'cuisine:indian': ['Indien', 'Indian'],
  'cuisine:canadian': ['Classique d’ici', 'Canadian classic'],
  'cuisine:spanish': ['Espagnol', 'Spanish'],
  'cuisine:greek': ['Grec', 'Greek'],
  'protein:chicken': ['Poulet', 'Chicken'],
  'protein:beef': ['Bœuf', 'Beef'],
  'protein:tofu': ['Tofu', 'Tofu'],
  'protein:legumes': ['Légumineuses', 'Legumes'],
  'protein:eggs': ['Œufs', 'Eggs'],
  'protein:cheese': ['Fromage', 'Cheese'],
  'protein:none': ['Sans protéine', 'No protein'],
  'time:quick': ['Rapide', 'Quick'],
  'time:medium': ['30–45 min', '30–45 min'],
  'time:long': ['Mijoté', 'Slow-cooked'],
  'style:bowl': ['Bol', 'Bowl'],
  'style:salad': ['Salade', 'Salad'],
  'style:comfort': ['Réconfort', 'Comfort food'],
  'style:brunch': ['Brunch', 'Brunch'],
  'style:stir-fry': ['Sauté', 'Stir-fry'],
  'style:handheld': ['À la main', 'Handheld'],
  'style:soup': ['Soupe', 'Soup'],
  'style:sheet-pan': ['Une plaque', 'Sheet-pan'],
  'style:breakfast': ['Déjeuner', 'Breakfast'],
  'diet:vegetarian': ['Végé', 'Vegetarian'],
  'diet:vegan': ['Végane', 'Vegan'],
};

export function tagLabel(tag: string, lang: Lang): string {
  const t = TAGS[tag];
  if (t) return lang === 'fr' ? t[0] : t[1];
  return tag.split(':').pop() ?? tag;
}

/** Lowercase without accents, for search: "Œufs" and "oeufs" match. */
export function normalizeText(text: string): string {
  return text.toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').normalize('NFD').replace(/[̀-ͯ]/g, '');
}

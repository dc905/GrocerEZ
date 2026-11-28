import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { resolveApiUrl } from './api-url';
import type {
  BarcodeResult,
  ChefPicks,
  DeckItem,
  HouseholdMember,
  Me,
  NewProduct,
  Session,
  IngredientVerdict,
  Group,
  Home,
  ProductDetail,
  ProductSummary,
  Profile,
  RecipeCard,
  RecipeDetail,
  ShoppingList,
  Store,
  StorePrice,
  Taste,
  WeekPlan,
} from './types';

// See lib/api-url.ts: no IP to type in; set EXPO_PUBLIC_API_URL only to override.
export const API_URL = resolveApiUrl({
  envUrl: process.env.EXPO_PUBLIC_API_URL,
  hostUri: Constants.expoConfig?.hostUri,
  webHostname: Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.hostname : null,
});

/**
 * The signed-in account. Set by SessionProvider (lib/session.tsx) after it
 * loads the token from the phone; every request below sends it.
 */
let auth: { token: string; userId: number } | null = null;

export function setAuth(next: { token: string; userId: number } | null) {
  auth = next;
}

export function currentUserId(): number {
  if (!auth) throw new ApiError(401, 'Not signed in');
  return auth.userId;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(auth ? { Authorization: `Bearer ${auth.token}` } : {}),
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      detail = typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail);
    } catch {
      // keep statusText
    }
    throw new ApiError(res.status, detail);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

const post = <T>(path: string, body?: unknown) =>
  request<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });
const patch = <T>(path: string, body: unknown) => request<T>(path, { method: 'PATCH', body: JSON.stringify(body) });
const del = (path: string) => request<void>(path, { method: 'DELETE' });

const put = <T>(path: string, body: unknown) => request<T>(path, { method: 'PUT', body: JSON.stringify(body) });

/** `/users/<me>`: computed per call, since the account can change (sign in / out). */
const me = () => `/users/${currentUserId()}`;

export type MemberInput = Omit<HouseholdMember, 'id'>;

export const api = {
  // Account
  guest: (display_name: string, lang: string) => post<Session>('/auth/guest', { display_name, lang }),
  login: (email: string, password: string) => post<Session>('/auth/login', { email, password }),
  demo: () => post<Session>('/auth/demo'),
  me: () => request<Me>('/auth/me'),
  register: (email: string, password: string) => post<Me>('/auth/register', { email, password }),
  logout: () => post<void>('/auth/logout'),
  deleteAccount: () => del('/auth/me'),

  stores: () => request<Store[]>('/stores'),
  groups: () => request<Group[]>('/groups'),
  products: (q = '', category?: string) => {
    const params = new URLSearchParams({ q });
    if (category) params.set('category', category);
    return request<ProductSummary[]>(`/products?${params}`);
  },
  product: (id: number) => request<ProductDetail>(`/products/${id}`),
  reportPrice: (
    productId: number,
    body: { store_id: number; price_cents: number; kind?: 'regular' | 'sale'; valid_until?: string; source?: string },
  ) => post<StorePrice>(`/products/${productId}/reports`, { source: 'manual', ...body }),
  barcode: (code: string) => request<BarcodeResult>(`/barcodes/${encodeURIComponent(code)}`),
  createProduct: (body: NewProduct) => post<ProductSummary>('/products', body),

  home: () => request<Home>(`${me()}/home`),
  profile: () => request<Profile>(me()),
  updateProfile: (
    body: Partial<
      Pick<
        Profile,
        'display_name' | 'lang' | 'allergies' | 'diets' | 'never_groups' | 'favourite_store_ids' | 'meals_per_week'
      >
    >,
  ) => patch<Profile>(me(), body),

  deck: (limit = 12) => request<DeckItem[]>(`${me()}/chef/deck?limit=${limit}`),
  swipeIngredient: (group_slug: string, verdict: IngredientVerdict) =>
    post<Taste>(`${me()}/chef/ingredient`, { group_slug, verdict }),
  swipe: (recipe_id: number, liked: boolean) => post<Taste>(`${me()}/chef/swipe`, { recipe_id, liked }),
  resetTaste: () => post<{ ok: boolean }>(`${me()}/chef/reset`),
  plan: () => request<WeekPlan>(`${me()}/chef/plan`),
  removeFromPlan: (recipeId: number) => del(`${me()}/chef/plan/${recipeId}`),
  recipe: (id: number) => request<RecipeDetail>(`/recipes/${id}`),
  picks: (q = '') => request<ChefPicks>(`${me()}/chef/picks?${new URLSearchParams({ q })}`),

  addMember: (body: MemberInput) => post<Profile>(`${me()}/household`, body),
  updateMember: (id: number, body: MemberInput) => put<Profile>(`${me()}/household/${id}`, body),
  deleteMember: (id: number) => request<Profile>(`${me()}/household/${id}`, { method: 'DELETE' }),
  recipeToList: (recipeId: number) => post<{ added: number }>(`${me()}/chef/plan/${recipeId}/to-list`),

  list: () => request<ShoppingList>(`${me()}/list`),
  addToList: (group_slug: string, quantity = 1) => post<ShoppingList>(`${me()}/list`, { group_slug, quantity }),
  updateListItem: (id: number, body: { quantity?: number; checked?: boolean }) =>
    patch<ShoppingList>(`${me()}/list/${id}`, body),
  deleteListItem: (id: number) => del(`${me()}/list/${id}`),
};

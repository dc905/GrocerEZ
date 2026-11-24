import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { resolveApiUrl } from './api-url';
import type {
  DeckItem,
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

// No sign-in yet: everything runs as the seeded demo user.
export const USER_ID = 1;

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
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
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

const u = `/users/${USER_ID}`;

export const api = {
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
  ) => post<StorePrice>(`/products/${productId}/reports`, { source: 'manual', ...body, user_id: USER_ID }),

  home: () => request<Home>(`${u}/home`),
  profile: () => request<Profile>(u),
  updateProfile: (
    body: Partial<
      Pick<Profile, 'display_name' | 'lang' | 'allergies' | 'diets' | 'never_groups' | 'favourite_store_ids'>
    >,
  ) => patch<Profile>(u, body),

  deck: (limit = 12) => request<DeckItem[]>(`${u}/chef/deck?limit=${limit}`),
  swipeIngredient: (group_slug: string, verdict: IngredientVerdict) =>
    post<Taste>(`${u}/chef/ingredient`, { group_slug, verdict }),
  swipe: (recipe_id: number, liked: boolean) => post<Taste>(`${u}/chef/swipe`, { recipe_id, liked }),
  resetTaste: () => post<{ ok: boolean }>(`${u}/chef/reset`),
  plan: () => request<WeekPlan>(`${u}/chef/plan`),
  removeFromPlan: (recipeId: number) => del(`${u}/chef/plan/${recipeId}`),
  recipe: (id: number) => request<RecipeDetail>(`/recipes/${id}?user_id=${USER_ID}`),
  recipeToList: (recipeId: number) => post<{ added: number }>(`${u}/chef/plan/${recipeId}/to-list`),

  list: () => request<ShoppingList>(`${u}/list`),
  addToList: (group_slug: string, quantity = 1) => post<ShoppingList>(`${u}/list`, { group_slug, quantity }),
  updateListItem: (id: number, body: { quantity?: number; checked?: boolean }) =>
    patch<ShoppingList>(`${u}/list/${id}`, body),
  deleteListItem: (id: number) => del(`${u}/list/${id}`),
};

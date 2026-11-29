import type { Category, Product, ProductVariant, TenantConfig } from '../types/menu';

export interface MenuPayload {
  tenant: TenantConfig;
  categories: Category[];
  products: Product[];
  storageReady: boolean;
}

export interface AuthStatusPayload {
  configured: boolean;
  storageReady?: boolean;
}

async function requestJson<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(url, {
    ...options,
    headers,
  });

  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Erro na requisição (${res.status}).`);
  }
  return data;
}

export function slugify(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

export function fetchMenu(): Promise<MenuPayload> {
  return requestJson<MenuPayload>('/api/menu');
}

export function fetchAuthStatus(): Promise<AuthStatusPayload> {
  return requestJson<AuthStatusPayload>('/api/auth/status');
}

export function loginWithPassword(password: string): Promise<{ token: string }> {
  return requestJson<{ token: string }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
}

export function verifySession(token: string): Promise<{ authenticated: boolean }> {
  return requestJson<{ authenticated: boolean }>('/api/auth/verify', {}, token);
}

export function updateSettings(
  token: string,
  payload: { name: string; logoUrl: string; openingHours: string }
): Promise<{ tenant: TenantConfig }> {
  return requestJson<{ tenant: TenantConfig }>(
    '/api/admin/settings',
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    },
    token
  );
}

export function saveCategory(
  token: string,
  payload: { id?: string; name: string; slug?: string; order: number; active: boolean }
): Promise<{ categories: Category[] }> {
  return requestJson<{ categories: Category[] }>(
    '/api/admin/categories',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token
  );
}

export function deleteCategory(
  token: string,
  id: string
): Promise<{ categories: Category[] }> {
  return requestJson<{ categories: Category[] }>(
    `/api/admin/categories/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    token
  );
}

export function saveProduct(
  token: string,
  payload: {
    id?: string;
    name: string;
    description: string;
    price: number;
    variants?: ProductVariant[];
    categoryId: string;
    imageUrl?: string;
    available: boolean;
    featured: boolean;
    order: number;
  }
): Promise<{ products: Product[] }> {
  return requestJson<{ products: Product[] }>(
    '/api/admin/products',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token
  );
}

export function toggleProductAvailability(
  token: string,
  id: string,
  available: boolean
): Promise<{ products: Product[] }> {
  return requestJson<{ products: Product[] }>(
    `/api/admin/products/${encodeURIComponent(id)}/availability`,
    {
      method: 'PATCH',
      body: JSON.stringify({ available }),
    },
    token
  );
}

export function deleteProduct(
  token: string,
  id: string
): Promise<{ products: Product[] }> {
  return requestJson<{ products: Product[] }>(
    `/api/admin/products/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    token
  );
}

export function restoreDemoCatalog(
  token: string
): Promise<{ categories: Category[]; products: Product[] }> {
  return requestJson<{ categories: Category[]; products: Product[] }>(
    '/api/admin/restore-demo',
    { method: 'POST' },
    token
  );
}

export function uploadImage(
  token: string,
  payload: { mimeType: 'image/jpeg' | 'image/png' | 'image/webp'; dataBase64: string }
): Promise<{ url: string }> {
  return requestJson<{ url: string }>(
    '/api/admin/upload',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token
  );
}

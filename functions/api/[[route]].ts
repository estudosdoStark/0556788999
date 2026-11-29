import {
  DEMO_CATEGORIES,
  DEMO_PRODUCTS,
  DEMO_TENANT_SETTINGS,
} from '../../src/data/demoData';
import type { Category, Product, TenantConfig } from '../../src/types/menu';

interface KVNamespaceLike {
  get(key: string, type: 'text'): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
}

interface Env {
  MENU_KV?: KVNamespaceLike;
  ADMIN_PASSWORD?: string;
  SESSION_SECRET?: string;
  VITE_TENANT_ID?: string;
}

interface StoredTenantRecord {
  tenant: TenantConfig;
  categories: Category[];
  products: Product[];
  adminPasswordHash?: string;
  updatedAt: string;
}

interface PagesContext {
  request: Request;
  env: Env;
  params: { route?: string[] };
}

function getTenantId(env: Env): string {
  const raw = (env.VITE_TENANT_ID || 'forno-27').trim();
  return /^[a-zA-Z0-9_-]+$/.test(raw) ? raw : 'forno-27';
}

function createDefaultRecord(tenantId: string): StoredTenantRecord {
  return {
    tenant: {
      id: tenantId,
      name: DEMO_TENANT_SETTINGS.name,
      slug: tenantId,
      logoUrl: DEMO_TENANT_SETTINGS.logoUrl ?? '',
      whatsapp: DEMO_TENANT_SETTINGS.whatsapp,
      address: DEMO_TENANT_SETTINGS.address,
      openingHours: DEMO_TENANT_SETTINGS.openingHours,
      instagram: DEMO_TENANT_SETTINGS.instagram ?? '',
      deliveryInfo: DEMO_TENANT_SETTINGS.deliveryInfo ?? '',
      aboutTitle: DEMO_TENANT_SETTINGS.aboutTitle ?? '',
      aboutText: DEMO_TENANT_SETTINGS.aboutText ?? '',
      adminUid: 'password-admin',
    },
    categories: DEMO_CATEGORIES.map((c) => ({ ...c })),
    products: DEMO_PRODUCTS.map((p) => ({ ...p })),
    updatedAt: new Date().toISOString(),
  };
}

async function readStore(env: Env): Promise<{ record: StoredTenantRecord; storageReady: boolean }> {
  const tenantId = getTenantId(env);
  if (!env.MENU_KV) {
    return { record: createDefaultRecord(tenantId), storageReady: false };
  }
  const raw = await env.MENU_KV.get(`tenant:${tenantId}`, 'text');
  if (!raw) {
    return { record: createDefaultRecord(tenantId), storageReady: true };
  }
  try {
    const parsed = JSON.parse(raw) as StoredTenantRecord;
    return {
      record: {
        tenant: parsed.tenant || createDefaultRecord(tenantId).tenant,
        categories: Array.isArray(parsed.categories) ? parsed.categories : [],
        products: Array.isArray(parsed.products) ? parsed.products : [],
        adminPasswordHash: parsed.adminPasswordHash,
        updatedAt: parsed.updatedAt || new Date().toISOString(),
      },
      storageReady: true,
    };
  } catch {
    return { record: createDefaultRecord(tenantId), storageReady: true };
  }
}

async function writeStore(env: Env, record: StoredTenantRecord): Promise<boolean> {
  if (!env.MENU_KV) return false;
  const tenantId = getTenantId(env);
  await env.MENU_KV.put(`tenant:${tenantId}`, JSON.stringify(record));
  return true;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): Uint8Array<ArrayBuffer> {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function sha256(text: string): Promise<Uint8Array<ArrayBuffer>> {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return new Uint8Array(digest as ArrayBuffer);
}

async function safeCompare(a: string, b: string): Promise<boolean> {
  const hashA = await sha256(a);
  const hashB = await sha256(b);
  if (hashA.length !== hashB.length) return false;
  let diff = 0;
  for (let i = 0; i < hashA.length; i++) {
    diff |= hashA[i] ^ hashB[i];
  }
  return diff === 0;
}

async function hashPasswordPBKDF2(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)));
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    key,
    256
  );
  return `pbkdf2:${toBase64Url(salt)}:${toBase64Url(new Uint8Array(bits))}`;
}

async function verifyPasswordPBKDF2(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'pbkdf2') return false;
  const salt = fromBase64Url(parts[1]);
  const expected = parts[2];
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    key,
    256
  );
  const actual = toBase64Url(new Uint8Array(bits));
  return safeCompare(actual, expected);
}

async function getHmacKey(env: Env, record: StoredTenantRecord): Promise<CryptoKey> {
  const secretSource =
    (env.SESSION_SECRET || '').trim() ||
    (env.ADMIN_PASSWORD || '').trim() ||
    record.adminPasswordHash ||
    '';
  const rawKey = await sha256(`forno-session:${secretSource}:${getTenantId(env)}`);
  return crypto.subtle.importKey(
    'raw',
    rawKey,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

async function signToken(env: Env, record: StoredTenantRecord): Promise<string> {
  const payload = toBase64Url(
    new TextEncoder().encode(
      JSON.stringify({
        tenant: getTenantId(env),
        iat: Date.now(),
        exp: Date.now() + 12 * 60 * 60 * 1000,
      })
    )
  );
  const key = await getHmacKey(env, record);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return `${payload}.${toBase64Url(new Uint8Array(sig))}`;
}

async function verifyToken(token: string, env: Env, record: StoredTenantRecord): Promise<boolean> {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  try {
    const key = await getHmacKey(env, record);
    const validSig = await crypto.subtle.verify(
      'HMAC',
      key,
      fromBase64Url(sig),
      new TextEncoder().encode(payload)
    );
    if (!validSig) return false;
    const decoded = JSON.parse(
      new TextDecoder().decode(fromBase64Url(payload))
    ) as { tenant?: string; exp?: number };
    return (
      decoded.tenant === getTenantId(env) &&
      typeof decoded.exp === 'number' &&
      decoded.exp > Date.now()
    );
  } catch {
    return false;
  }
}

function sanitizeSlug(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

function sanitizeImageUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().slice(0, 500);
  if (!trimmed) return '';
  if (trimmed.startsWith('/src/assets/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return trimmed;
    }
    return '';
  } catch {
    return '';
  }
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

async function parseBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const data = await request.json();
    return data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export async function onRequest(context: PagesContext): Promise<Response> {
  const { request, env } = context;
  const url = new URL(request.url);
  const route = url.pathname.replace(/^\/api\/?/, '').replace(/\/+$/, '');
  const method = request.method.toUpperCase();

  const { record, storageReady } = await readStore(env);
  const envPassword = (env.ADMIN_PASSWORD || '').trim();

  // Public Menu
  if (method === 'GET' && route === 'menu') {
    return jsonResponse({
      tenant: record.tenant,
      categories: record.categories,
      products: record.products,
      storageReady,
    });
  }

  // Auth Status
  if (method === 'GET' && route === 'auth/status') {
    if (envPassword.length > 0) {
      return jsonResponse({ configured: true, source: 'env', storageReady });
    }
    if (record.adminPasswordHash) {
      return jsonResponse({ configured: true, source: 'claimed', storageReady });
    }
    return jsonResponse({ configured: false, source: 'unclaimed', storageReady });
  }

  // First-run password setup
  if (method === 'POST' && route === 'auth/setup') {
    if (envPassword.length > 0 || record.adminPasswordHash) {
      return jsonResponse({ error: 'A senha administrativa já está configurada.' }, 409);
    }
    if (!storageReady) {
      return jsonResponse(
        {
          error:
            'Vincule um KV Namespace chamado MENU_KV no Cloudflare Pages (ou defina ADMIN_PASSWORD nas variáveis de ambiente).',
        },
        500
      );
    }
    const body = await parseBody(request);
    const password = typeof body.password === 'string' ? body.password.trim() : '';
    if (password.length < 4 || password.length > 100) {
      return jsonResponse({ error: 'A senha deve ter entre 4 e 100 caracteres.' }, 400);
    }
    record.adminPasswordHash = await hashPasswordPBKDF2(password);
    record.updatedAt = new Date().toISOString();
    await writeStore(env, record);
    const token = await signToken(env, record);
    return jsonResponse({ token, source: 'claimed' });
  }

  // Password-only Login
  if (method === 'POST' && route === 'auth/login') {
    const body = await parseBody(request);
    const password = typeof body.password === 'string' ? body.password : '';
    if (!password) {
      return jsonResponse({ error: 'Informe a senha.' }, 400);
    }

    let valid = false;
    if (envPassword.length > 0) {
      valid = await safeCompare(password, envPassword);
    } else if (record.adminPasswordHash) {
      valid = await verifyPasswordPBKDF2(password, record.adminPasswordHash);
    } else {
      return jsonResponse(
        { error: 'Nenhuma senha foi definida ainda. Crie a primeira senha abaixo.' },
        400
      );
    }

    if (!valid) {
      return jsonResponse({ error: 'Senha incorreta.' }, 401);
    }

    const token = await signToken(env, record);
    return jsonResponse({ token });
  }

  // All remaining routes require Bearer token
  const authHeader = request.headers.get('Authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token || !(await verifyToken(token, env, record))) {
    return jsonResponse({ error: 'Sessão expirada ou não autorizada.' }, 401);
  }

  if (method === 'GET' && route === 'auth/verify') {
    return jsonResponse({ authenticated: true });
  }

  if (!storageReady) {
    return jsonResponse(
      {
        error:
          'Armazenamento KV (MENU_KV) ainda não vinculado nas configurações de Functions do Cloudflare Pages.',
      },
      500
    );
  }

  // Update Settings
  if (method === 'PUT' && route === 'admin/settings') {
    const body = await parseBody(request);
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';
    const openingHours =
      typeof body.openingHours === 'string' ? body.openingHours.trim().slice(0, 220) : '';
    const logoUrl = sanitizeImageUrl(body.logoUrl);

    if (name.length < 2) {
      return jsonResponse(
        { error: 'O nome da pizzaria deve ter pelo menos 2 caracteres.' },
        400
      );
    }

    record.tenant = {
      ...record.tenant,
      name,
      logoUrl,
      openingHours,
    };
    record.updatedAt = new Date().toISOString();
    await writeStore(env, record);
    return jsonResponse({ tenant: record.tenant });
  }

  // Save Category
  if (method === 'POST' && route === 'admin/categories') {
    const body = await parseBody(request);
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 60) : '';
    const rawSlug = typeof body.slug === 'string' ? body.slug : name;
    const slug = sanitizeSlug(rawSlug) || `cat-${Date.now().toString(36)}`;
    const order = Math.max(0, Math.min(10000, Number(body.order) || 0));
    const active = Boolean(body.active ?? true);

    if (name.length < 2) {
      return jsonResponse(
        { error: 'O nome da categoria deve ter pelo menos 2 caracteres.' },
        400
      );
    }

    if (id) {
      const idx = record.categories.findIndex((c) => c.id === id);
      if (idx === -1) return jsonResponse({ error: 'Categoria não encontrada.' }, 404);
      record.categories[idx] = { ...record.categories[idx], name, slug, order, active };
    } else {
      record.categories.push({
        id: `${slug.slice(0, 36)}-${Date.now().toString(36)}`,
        name,
        slug,
        order,
        active,
      });
    }

    record.categories.sort((a, b) => a.order - b.order);
    record.updatedAt = new Date().toISOString();
    await writeStore(env, record);
    return jsonResponse({ categories: record.categories });
  }

  // Delete Category
  if (method === 'DELETE' && route.startsWith('admin/categories/')) {
    const id = decodeURIComponent(route.replace('admin/categories/', ''));
    const linked = record.products.filter((p) => p.categoryId === id).length;
    if (linked > 0) {
      return jsonResponse(
        {
          error: `Não é possível excluir: há ${linked} produto(s) vinculado(s) a esta categoria.`,
        },
        400
      );
    }
    record.categories = record.categories.filter((c) => c.id !== id);
    record.updatedAt = new Date().toISOString();
    await writeStore(env, record);
    return jsonResponse({ categories: record.categories });
  }

  // Save Product
  if (method === 'POST' && route === 'admin/products') {
    const body = await parseBody(request);
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '';
    const description =
      typeof body.description === 'string' ? body.description.trim().slice(0, 280) : '';
    const price = Number(body.price);
    const categoryId = typeof body.categoryId === 'string' ? body.categoryId.trim() : '';
    const imageUrl = sanitizeImageUrl(body.imageUrl);
    const featured = Boolean(body.featured);
    const available = Boolean(body.available ?? true);
    const order = Math.max(0, Math.min(10000, Number(body.order) || 0));

    if (name.length < 2) {
      return jsonResponse(
        { error: 'O nome do produto deve ter pelo menos 2 caracteres.' },
        400
      );
    }
    if (!Number.isFinite(price) || price < 0 || price > 10000) {
      return jsonResponse(
        { error: 'Informe um preço válido entre R$ 0,00 e R$ 10.000,00.' },
        400
      );
    }
    if (!record.categories.some((c) => c.id === categoryId)) {
      return jsonResponse({ error: 'Selecione uma categoria válida.' }, 400);
    }

    if (id) {
      const idx = record.products.findIndex((p) => p.id === id);
      if (idx === -1) return jsonResponse({ error: 'Produto não encontrado.' }, 404);
      record.products[idx] = {
        ...record.products[idx],
        name,
        description,
        price: Number(price.toFixed(2)),
        imageUrl,
        categoryId,
        featured,
        available,
        order,
      };
    } else {
      const slug = sanitizeSlug(name).slice(0, 36) || 'item';
      record.products.push({
        id: `${slug}-${Date.now().toString(36)}`,
        name,
        description,
        price: Number(price.toFixed(2)),
        imageUrl,
        categoryId,
        featured,
        available,
        order,
      });
    }

    record.products.sort((a, b) => a.order - b.order);
    record.updatedAt = new Date().toISOString();
    await writeStore(env, record);
    return jsonResponse({ products: record.products });
  }

  // Toggle Product Availability
  if (
    method === 'PATCH' &&
    route.startsWith('admin/products/') &&
    route.endsWith('/availability')
  ) {
    const id = decodeURIComponent(
      route.replace('admin/products/', '').replace('/availability', '')
    );
    const body = await parseBody(request);
    const available = Boolean(body.available);
    const idx = record.products.findIndex((p) => p.id === id);
    if (idx === -1) return jsonResponse({ error: 'Produto não encontrado.' }, 404);
    record.products[idx] = { ...record.products[idx], available };
    record.updatedAt = new Date().toISOString();
    await writeStore(env, record);
    return jsonResponse({ products: record.products });
  }

  // Delete Product
  if (method === 'DELETE' && route.startsWith('admin/products/')) {
    const id = decodeURIComponent(route.replace('admin/products/', ''));
    record.products = record.products.filter((p) => p.id !== id);
    record.updatedAt = new Date().toISOString();
    await writeStore(env, record);
    return jsonResponse({ products: record.products });
  }

  // Restore Demo
  if (method === 'POST' && route === 'admin/restore-demo') {
    record.categories = DEMO_CATEGORIES.map((c) => ({ ...c }));
    record.products = DEMO_PRODUCTS.map((p) => ({ ...p }));
    record.updatedAt = new Date().toISOString();
    await writeStore(env, record);
    return jsonResponse({ categories: record.categories, products: record.products });
  }

  return jsonResponse({ error: 'Rota não encontrada.' }, 404);
}

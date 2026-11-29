import {
  DEMO_CATEGORIES,
  DEMO_PRODUCTS,
  DEMO_TENANT_SETTINGS,
} from '../../src/data/demoData';
import type { Category, Product, TenantConfig } from '../../src/types/menu';

interface KVNamespaceLike {
  get(key: string, type: 'text'): Promise<string | null>;
  get(key: string, type: 'arrayBuffer'): Promise<ArrayBuffer | null>;
  put(key: string, value: string | ArrayBuffer): Promise<void>;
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

const loginAttempts = new Map<string, { count: number; resetAt: number }>();
const MAX_LOGIN_ATTEMPTS = 5;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt <= now) return true;
  return entry.count < MAX_LOGIN_ATTEMPTS;
}

function recordFailedLogin(ip: string): void {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

async function getHmacKey(env: Env): Promise<CryptoKey> {
  const secretSource =
    (env.SESSION_SECRET || '').trim() || (env.ADMIN_PASSWORD || '').trim();
  const rawKey = await sha256(`forno-session:${secretSource}:${getTenantId(env)}`);
  return crypto.subtle.importKey(
    'raw',
    rawKey,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

async function signToken(env: Env): Promise<string> {
  const payload = toBase64Url(
    new TextEncoder().encode(
      JSON.stringify({
        tenant: getTenantId(env),
        iat: Date.now(),
        exp: Date.now() + 12 * 60 * 60 * 1000,
      })
    )
  );
  const key = await getHmacKey(env);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return `${payload}.${toBase64Url(new Uint8Array(sig))}`;
}

async function verifyToken(token: string, env: Env): Promise<boolean> {
  if (!(env.ADMIN_PASSWORD || '').trim()) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  try {
    const key = await getHmacKey(env);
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

const IMAGE_FILENAME_RE = /^[a-z0-9-]+\.(jpg|png|webp)$/;

const MIME_TO_EXT: Record<string, { ext: 'jpg' | 'png' | 'webp'; mime: string }> = {
  'image/jpeg': { ext: 'jpg', mime: 'image/jpeg' },
  'image/png': { ext: 'png', mime: 'image/png' },
  'image/webp': { ext: 'webp', mime: 'image/webp' },
};

const EXT_TO_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function hasValidImageMagicBytes(bytes: Uint8Array, mimeType: string): boolean {
  if (mimeType === 'image/jpeg') {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }
  if (mimeType === 'image/webp') {
    return (
      bytes.length >= 12 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    );
  }
  return false;
}

function sanitizeImageUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().slice(0, 500);
  if (!trimmed) return '';
  if (trimmed.startsWith('/src/assets/')) return trimmed;
  if (/^\/api\/images\/[a-z0-9-]+\.(jpg|png|webp)$/.test(trimmed)) return trimmed;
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

function sanitizeVariants(raw: unknown): Array<{ label: string; price: number }> | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const cleaned: Array<{ label: string; price: number }> = [];
  for (const item of raw.slice(0, 10)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as { label?: unknown; price?: unknown };
    const label = typeof rec.label === 'string' ? rec.label.trim().slice(0, 40) : '';
    const price = Number(rec.price);
    if (label.length >= 1 && Number.isFinite(price) && price >= 0 && price <= 10000) {
      cleaned.push({ label, price: Number(price.toFixed(2)) });
    }
  }
  return cleaned.length > 0 ? cleaned : undefined;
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

  // Public Uploaded Images (serve directly before reading full tenant catalog)
  if (method === 'GET' && route.startsWith('images/')) {
    const id = route.slice('images/'.length).trim();
    if (!IMAGE_FILENAME_RE.test(id) || !env.MENU_KV) {
      return new Response(null, { status: 404 });
    }
    const tenantId = getTenantId(env);
    const data = await env.MENU_KV.get(`img:${tenantId}:${id}`, 'arrayBuffer');
    if (!data) {
      return new Response(null, { status: 404 });
    }
    const ext = id.split('.').pop() || 'jpg';
    return new Response(data, {
      status: 200,
      headers: {
        'Content-Type': EXT_TO_MIME[ext] || 'image/jpeg',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
  }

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
    return jsonResponse({ configured: envPassword.length > 0, storageReady });
  }

  // Password-only Login (strictly via Cloudflare ADMIN_PASSWORD env/secret)
  if (method === 'POST' && route === 'auth/login') {
    if (envPassword.length === 0) {
      return jsonResponse(
        {
          error:
            'A senha administrativa (ADMIN_PASSWORD) ainda não foi configurada no Cloudflare Pages.',
        },
        503
      );
    }

    const clientIp = request.headers.get('CF-Connecting-IP') || 'unknown';
    if (!checkRateLimit(clientIp)) {
      return jsonResponse(
        { error: 'Muitas tentativas incorretas. Aguarde alguns minutos para tentar novamente.' },
        429
      );
    }

    const body = await parseBody(request);
    const password = typeof body.password === 'string' ? body.password : '';
    if (!password) {
      return jsonResponse({ error: 'Informe a senha.' }, 400);
    }

    const valid = await safeCompare(password, envPassword);
    if (!valid) {
      recordFailedLogin(clientIp);
      return jsonResponse({ error: 'Senha incorreta.' }, 401);
    }

    loginAttempts.delete(clientIp);
    const token = await signToken(env);
    return jsonResponse({ token });
  }

  // All remaining routes require Bearer token and configured ADMIN_PASSWORD
  if (envPassword.length === 0) {
    return jsonResponse(
      { error: 'Painel bloqueado: configure ADMIN_PASSWORD nas variáveis do Cloudflare Pages.' },
      503
    );
  }
  const authHeader = request.headers.get('Authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token || !(await verifyToken(token, env))) {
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
    const rawPrice = Number(body.price);
    const variants = sanitizeVariants(body.variants);
    const price = variants
      ? Math.min(...variants.map((v) => v.price))
      : rawPrice;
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
        variants,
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
        variants,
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

  // Upload Photo (Product or Logo)
  if (method === 'POST' && route === 'admin/upload') {
    if (!env.MENU_KV) {
      return jsonResponse({ error: 'KV MENU_KV não vinculado.' }, 500);
    }
    const body = await parseBody(request);
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim() : '';
    const dataBase64 = typeof body.dataBase64 === 'string' ? body.dataBase64.trim() : '';
    const spec = MIME_TO_EXT[mimeType];
    if (!spec) {
      return jsonResponse({ error: 'Formato inválido. Envie JPG, PNG ou WebP.' }, 400);
    }
    if (!dataBase64 || dataBase64.length > 950_000) {
      return jsonResponse({ error: 'A imagem excede o tamanho máximo permitido.' }, 400);
    }

    let bytes: Uint8Array<ArrayBuffer>;
    try {
      bytes = base64ToBytes(dataBase64);
    } catch {
      return jsonResponse({ error: 'Dados da imagem inválidos.' }, 400);
    }

    if (bytes.length === 0 || bytes.length > 650 * 1024) {
      return jsonResponse(
        { error: 'A imagem deve ter no máximo 650 KB após compressão.' },
        400
      );
    }
    if (!hasValidImageMagicBytes(bytes, spec.mime)) {
      return jsonResponse({ error: 'O arquivo não corresponde a uma imagem válida.' }, 400);
    }

    const randomHex = Array.from(crypto.getRandomValues(new Uint8Array(4)))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    const filename = `img-${Date.now().toString(36)}-${randomHex}.${spec.ext}`;
    const tenantId = getTenantId(env);
    await env.MENU_KV.put(`img:${tenantId}:${filename}`, bytes.buffer);

    return jsonResponse({ url: `/api/images/${filename}` });
  }

  return jsonResponse({ error: 'Rota não encontrada.' }, 404);
}

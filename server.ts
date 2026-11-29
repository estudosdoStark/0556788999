import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import 'dotenv/config';
import {
  DEMO_CATEGORIES,
  DEMO_PRODUCTS,
  DEMO_TENANT_SETTINGS,
} from './src/data/demoData.ts';
import type { Category, Product, TenantConfig } from './src/types/menu.ts';

interface StoredTenantRecord {
  tenant: TenantConfig;
  categories: Category[];
  products: Product[];
  updatedAt: string;
}

const PORT = Number(process.env.PORT) || 3000;
const RAW_TENANT_ID = (process.env.VITE_TENANT_ID || 'forno-27').trim();
const TENANT_ID = /^[a-zA-Z0-9_-]+$/.test(RAW_TENANT_ID) ? RAW_TENANT_ID : 'forno-27';
const DATA_DIR = path.resolve(process.cwd(), '.data');
const DATA_FILE = path.resolve(DATA_DIR, `${TENANT_ID}.json`);
const IMAGES_DIR = path.resolve(DATA_DIR, 'images');

if (!DATA_FILE.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Caminho de dados inválido.');
}

// Session HMAC key in memory if SESSION_SECRET is not provided in env
const SESSION_SECRET =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

function createDefaultRecord(): StoredTenantRecord {
  return {
    tenant: {
      id: TENANT_ID,
      name: DEMO_TENANT_SETTINGS.name,
      slug: TENANT_ID,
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

function readStore(): StoredTenantRecord {
  try {
    if (!fs.existsSync(DATA_FILE)) {
      return createDefaultRecord();
    }
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw) as StoredTenantRecord;
    return {
      tenant: parsed.tenant || createDefaultRecord().tenant,
      categories: Array.isArray(parsed.categories) ? parsed.categories : [],
      products: Array.isArray(parsed.products) ? parsed.products : [],
      updatedAt: parsed.updatedAt || new Date().toISOString(),
    };
  } catch {
    return createDefaultRecord();
  }
}

function writeStore(record: StoredTenantRecord): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${DATA_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(record, null, 2), 'utf8');
  fs.renameSync(tmpFile, DATA_FILE);
}

// Rate limit failed login attempts per IP (5 attempts per 15 minutes)
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
const MAX_LOGIN_ATTEMPTS = 5;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || 'unknown';
}

function checkRateLimit(ip: string): { allowed: boolean; retryAfterSec?: number } {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    return { allowed: true };
  }
  if (entry.count >= MAX_LOGIN_ATTEMPTS) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000) };
  }
  return { allowed: true };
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

function clearFailedLogins(ip: string): void {
  loginAttempts.delete(ip);
}

function safeCompareText(a: string, b: string): boolean {
  const bufA = crypto.createHash('sha256').update(a).digest();
  const bufB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(bufA, bufB);
}

function signToken(): string {
  const payload = Buffer.from(
    JSON.stringify({
      tenant: TENANT_ID,
      iat: Date.now(),
      exp: Date.now() + 12 * 60 * 60 * 1000,
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  if (!safeCompareText(sig, expectedSig)) return false;
  try {
    const decoded = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8')
    ) as { tenant?: string; exp?: number };
    return (
      decoded.tenant === TENANT_ID &&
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

function hasValidImageMagicBytes(buf: Buffer, mimeType: string): boolean {
  if (mimeType === 'image/jpeg') {
    return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  if (mimeType === 'image/webp') {
    return (
      buf.length >= 12 &&
      buf.toString('ascii', 0, 4) === 'RIFF' &&
      buf.toString('ascii', 8, 12) === 'WEBP'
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

function getEnvPassword(): string {
  return (process.env.ADMIN_PASSWORD || '').trim();
}

function getAuthState(): {
  configured: boolean;
} {
  return { configured: getEnvPassword().length > 0 };
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (getEnvPassword().length === 0) {
    res.status(503).json({
      error: 'Painel bloqueado: configure ADMIN_PASSWORD nas variáveis de ambiente.',
    });
    return;
  }
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token || !verifyToken(token)) {
    res.status(401).json({ error: 'Sessão expirada ou não autorizada.' });
    return;
  }
  next();
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1500kb' }));

  // Public Uploaded Images
  app.get('/api/images/:id', (req, res) => {
    const id = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    if (!IMAGE_FILENAME_RE.test(id)) {
      res.status(404).end();
      return;
    }
    const filePath = path.resolve(IMAGES_DIR, id);
    if (!filePath.startsWith(IMAGES_DIR + path.sep) || !fs.existsSync(filePath)) {
      res.status(404).end();
      return;
    }
    const ext = id.split('.').pop() || 'jpg';
    res.setHeader('Content-Type', EXT_TO_MIME[ext] || 'image/jpeg');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(filePath);
  });

  // Public Menu
  app.get('/api/menu', (_req, res) => {
    const record = readStore();
    res.json({
      tenant: record.tenant,
      categories: record.categories,
      products: record.products,
      storageReady: true,
    });
  });

  // Auth Status
  app.get('/api/auth/status', (_req, res) => {
    res.json(getAuthState());
  });

  // Password-only Login (strictly via server ADMIN_PASSWORD)
  app.post('/api/auth/login', (req, res) => {
    const envPassword = getEnvPassword();
    if (envPassword.length === 0) {
      res.status(503).json({
        error: 'A senha administrativa (ADMIN_PASSWORD) ainda não foi configurada no servidor.',
      });
      return;
    }

    const ip = getClientIp(req);
    const rate = checkRateLimit(ip);
    if (!rate.allowed) {
      res.status(429).json({
        error: 'Muitas tentativas incorretas. Aguarde alguns minutos para tentar novamente.',
      });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) {
      res.status(400).json({ error: 'Informe a senha.' });
      return;
    }

    if (!safeCompareText(password, envPassword)) {
      recordFailedLogin(ip);
      res.status(401).json({ error: 'Senha incorreta.' });
      return;
    }

    clearFailedLogins(ip);
    res.json({ token: signToken() });
  });

  // Token Verification
  app.get('/api/auth/verify', requireAdmin, (_req, res) => {
    res.json({ authenticated: true });
  });

  // Update Storefront Settings
  app.put('/api/admin/settings', requireAdmin, (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 100) : '';
    const openingHours =
      typeof req.body?.openingHours === 'string'
        ? req.body.openingHours.trim().slice(0, 220)
        : '';
    const logoUrl = sanitizeImageUrl(req.body?.logoUrl);

    if (name.length < 2) {
      res.status(400).json({ error: 'O nome da pizzaria deve ter pelo menos 2 caracteres.' });
      return;
    }

    const record = readStore();
    record.tenant = {
      ...record.tenant,
      name,
      logoUrl,
      openingHours,
    };
    record.updatedAt = new Date().toISOString();
    writeStore(record);

    res.json({ tenant: record.tenant });
  });

  // Save (create/update) Category
  app.post('/api/admin/categories', requireAdmin, (req, res) => {
    const id = typeof req.body?.id === 'string' ? req.body.id.trim() : '';
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 60) : '';
    const rawSlug = typeof req.body?.slug === 'string' ? req.body.slug : name;
    const slug = sanitizeSlug(rawSlug) || `cat-${Date.now().toString(36)}`;
    const order = Math.max(0, Math.min(10000, Number(req.body?.order) || 0));
    const active = Boolean(req.body?.active ?? true);

    if (name.length < 2) {
      res.status(400).json({ error: 'O nome da categoria deve ter pelo menos 2 caracteres.' });
      return;
    }

    const record = readStore();
    if (id) {
      const idx = record.categories.findIndex((c) => c.id === id);
      if (idx === -1) {
        res.status(404).json({ error: 'Categoria não encontrada.' });
        return;
      }
      record.categories[idx] = {
        ...record.categories[idx],
        name,
        slug,
        order,
        active,
      };
    } else {
      const newId = `${slug.slice(0, 36)}-${Date.now().toString(36)}`;
      record.categories.push({
        id: newId,
        name,
        slug,
        order,
        active,
      });
    }

    record.categories.sort((a, b) => a.order - b.order);
    record.updatedAt = new Date().toISOString();
    writeStore(record);

    res.json({ categories: record.categories });
  });

  // Delete Category (only if no linked products)
  app.delete('/api/admin/categories/:id', requireAdmin, (req, res) => {
    const id = req.params.id;
    const record = readStore();
    const linked = record.products.filter((p) => p.categoryId === id).length;
    if (linked > 0) {
      res.status(400).json({
        error: `Não é possível excluir: há ${linked} produto(s) vinculado(s) a esta categoria.`,
      });
      return;
    }

    record.categories = record.categories.filter((c) => c.id !== id);
    record.updatedAt = new Date().toISOString();
    writeStore(record);
    res.json({ categories: record.categories });
  });

  // Save (create/update) Product
  app.post('/api/admin/products', requireAdmin, (req, res) => {
    const id = typeof req.body?.id === 'string' ? req.body.id.trim() : '';
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 80) : '';
    const description =
      typeof req.body?.description === 'string'
        ? req.body.description.trim().slice(0, 280)
        : '';
    const rawPrice = Number(req.body?.price);
    const variants = sanitizeVariants(req.body?.variants);
    const price = variants
      ? Math.min(...variants.map((v) => v.price))
      : rawPrice;
    const categoryId =
      typeof req.body?.categoryId === 'string' ? req.body.categoryId.trim() : '';
    const imageUrl = sanitizeImageUrl(req.body?.imageUrl);
    const featured = Boolean(req.body?.featured);
    const available = Boolean(req.body?.available ?? true);
    const order = Math.max(0, Math.min(10000, Number(req.body?.order) || 0));

    if (name.length < 2) {
      res.status(400).json({ error: 'O nome do produto deve ter pelo menos 2 caracteres.' });
      return;
    }
    if (!Number.isFinite(price) || price < 0 || price > 10000) {
      res.status(400).json({ error: 'Informe um preço válido entre R$ 0,00 e R$ 10.000,00.' });
      return;
    }

    const record = readStore();
    if (!record.categories.some((c) => c.id === categoryId)) {
      res.status(400).json({ error: 'Selecione uma categoria válida.' });
      return;
    }

    if (id) {
      const idx = record.products.findIndex((p) => p.id === id);
      if (idx === -1) {
        res.status(404).json({ error: 'Produto não encontrado.' });
        return;
      }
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
    writeStore(record);
    res.json({ products: record.products });
  });

  // Toggle Product Availability
  app.patch('/api/admin/products/:id/availability', requireAdmin, (req, res) => {
    const id = req.params.id;
    const available = Boolean(req.body?.available);
    const record = readStore();
    const idx = record.products.findIndex((p) => p.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Produto não encontrado.' });
      return;
    }
    record.products[idx] = { ...record.products[idx], available };
    record.updatedAt = new Date().toISOString();
    writeStore(record);
    res.json({ products: record.products });
  });

  // Delete Product
  app.delete('/api/admin/products/:id', requireAdmin, (req, res) => {
    const id = req.params.id;
    const record = readStore();
    record.products = record.products.filter((p) => p.id !== id);
    record.updatedAt = new Date().toISOString();
    writeStore(record);
    res.json({ products: record.products });
  });

  // Reset/Restore Demo Catalog
  app.post('/api/admin/restore-demo', requireAdmin, (_req, res) => {
    const record = readStore();
    record.categories = DEMO_CATEGORIES.map((c) => ({ ...c }));
    record.products = DEMO_PRODUCTS.map((p) => ({ ...p }));
    record.updatedAt = new Date().toISOString();
    writeStore(record);
    res.json({ categories: record.categories, products: record.products });
  });

  // Upload Photo (Product or Logo)
  app.post('/api/admin/upload', requireAdmin, (req, res) => {
    const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim() : '';
    const dataBase64 = typeof req.body?.dataBase64 === 'string' ? req.body.dataBase64.trim() : '';
    const spec = MIME_TO_EXT[mimeType];
    if (!spec) {
      res.status(400).json({ error: 'Formato inválido. Envie JPG, PNG ou WebP.' });
      return;
    }
    if (!dataBase64 || dataBase64.length > 950_000) {
      res.status(400).json({ error: 'A imagem excede o tamanho máximo permitido.' });
      return;
    }

    const buffer = Buffer.from(dataBase64, 'base64');
    if (buffer.length === 0 || buffer.length > 650 * 1024) {
      res.status(400).json({ error: 'A imagem deve ter no máximo 650 KB após compressão.' });
      return;
    }
    if (!hasValidImageMagicBytes(buffer, spec.mime)) {
      res.status(400).json({ error: 'O arquivo não corresponde a uma imagem válida.' });
      return;
    }

    if (!fs.existsSync(IMAGES_DIR)) {
      fs.mkdirSync(IMAGES_DIR, { recursive: true });
    }
    const filename = `img-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}.${spec.ext}`;
    const targetPath = path.resolve(IMAGES_DIR, filename);
    if (!targetPath.startsWith(IMAGES_DIR + path.sep)) {
      res.status(400).json({ error: 'Nome de arquivo inválido.' });
      return;
    }

    const tmpPath = `${targetPath}.tmp`;
    fs.writeFileSync(tmpPath, buffer);
    fs.renameSync(tmpPath, targetPath);

    res.json({ url: `/api/images/${filename}` });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FORNO 27 servidor rodando em http://0.0.0.0:${PORT}`);
  });
}

void startServer();

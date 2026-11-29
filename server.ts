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
  adminPasswordHash?: string;
  updatedAt: string;
}

const PORT = Number(process.env.PORT) || 3000;
const RAW_TENANT_ID = (process.env.VITE_TENANT_ID || 'forno-27').trim();
const TENANT_ID = /^[a-zA-Z0-9_-]+$/.test(RAW_TENANT_ID) ? RAW_TENANT_ID : 'forno-27';
const DATA_DIR = path.resolve(process.cwd(), '.data');
const DATA_FILE = path.resolve(DATA_DIR, `${TENANT_ID}.json`);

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
      adminPasswordHash: parsed.adminPasswordHash,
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

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifyStoredHash(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const actualBuf = crypto.scryptSync(password, salt, expectedBuf.length);
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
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

function getEnvPassword(): string {
  return (process.env.ADMIN_PASSWORD || '').trim();
}

function getAuthState(record: StoredTenantRecord): {
  configured: boolean;
  source: 'env' | 'claimed' | 'unclaimed';
} {
  if (getEnvPassword().length > 0) {
    return { configured: true, source: 'env' };
  }
  if (record.adminPasswordHash) {
    return { configured: true, source: 'claimed' };
  }
  return { configured: false, source: 'unclaimed' };
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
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
  app.use(express.json({ limit: '256kb' }));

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
    const record = readStore();
    res.json(getAuthState(record));
  });

  // One-time password claim when ADMIN_PASSWORD env var is unset
  app.post('/api/auth/setup', (req, res) => {
    const record = readStore();
    const state = getAuthState(record);
    if (state.configured) {
      res.status(409).json({
        error: 'A senha administrativa já está configurada.',
      });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    if (password.length < 4 || password.length > 100) {
      res.status(400).json({
        error: 'A senha deve ter entre 4 e 100 caracteres.',
      });
      return;
    }

    record.adminPasswordHash = hashPassword(password);
    record.updatedAt = new Date().toISOString();
    writeStore(record);

    res.json({ token: signToken(), source: 'claimed' });
  });

  // Password-only Login
  app.post('/api/auth/login', (req, res) => {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) {
      res.status(400).json({ error: 'Informe a senha.' });
      return;
    }

    const record = readStore();
    const envPassword = getEnvPassword();

    let valid = false;
    if (envPassword.length > 0) {
      valid = safeCompareText(password, envPassword);
    } else if (record.adminPasswordHash) {
      valid = verifyStoredHash(password, record.adminPasswordHash);
    } else {
      res.status(400).json({
        error: 'Nenhuma senha foi definida ainda. Crie a primeira senha abaixo.',
      });
      return;
    }

    if (!valid) {
      res.status(401).json({ error: 'Senha incorreta.' });
      return;
    }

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
    const price = Number(req.body?.price);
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

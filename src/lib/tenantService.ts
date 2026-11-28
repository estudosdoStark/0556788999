import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  DEMO_CATEGORIES,
  DEMO_PRODUCTS,
  DEMO_TENANT_SETTINGS,
} from '../data/demoData';
import type { Category, Product, TenantConfig } from '../types/menu';
import { db, handleFirestoreError, OperationType, TENANT_ID } from './firebase';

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

function clampString(value: string | undefined, max: number): string {
  return (value ?? '').trim().slice(0, max);
}

function sanitizeId(raw: string): string {
  const clean = slugify(raw).replace(/[^a-zA-Z0-9_-]/g, '');
  return clean || `item-${Date.now()}`;
}

export interface TenantSnapshotState {
  tenant: TenantConfig;
  categories: Category[];
  products: Product[];
  tenantExistsInDb: boolean;
  isUsingDemoCatalog: boolean;
}

export function getDemoFallbackState(): TenantSnapshotState {
  return {
    tenant: {
      id: TENANT_ID,
      adminUid: '',
      ...DEMO_TENANT_SETTINGS,
    },
    categories: DEMO_CATEGORIES.map((c) => ({ ...c })),
    products: DEMO_PRODUCTS.map((p) => ({ ...p })),
    tenantExistsInDb: false,
    isUsingDemoCatalog: true,
  };
}

export async function fetchTenantPublicData(
  tenantId: string = TENANT_ID
): Promise<TenantSnapshotState> {
  const tenantPath = `tenants/${tenantId}`;
  let tenantSnap;
  try {
    tenantSnap = await getDoc(doc(db, 'tenants', tenantId));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, tenantPath);
  }

  if (!tenantSnap.exists()) {
    return getDemoFallbackState();
  }

  const rawTenant = tenantSnap.data();
  const tenant: TenantConfig = {
    id: tenantSnap.id,
    name: String(rawTenant.name ?? DEMO_TENANT_SETTINGS.name),
    slug: String(rawTenant.slug ?? tenantSnap.id),
    logoUrl: rawTenant.logoUrl ? String(rawTenant.logoUrl) : '',
    whatsapp: String(rawTenant.whatsapp ?? DEMO_TENANT_SETTINGS.whatsapp),
    address: String(rawTenant.address ?? DEMO_TENANT_SETTINGS.address),
    openingHours: String(rawTenant.openingHours ?? DEMO_TENANT_SETTINGS.openingHours),
    instagram: rawTenant.instagram ? String(rawTenant.instagram) : '',
    deliveryInfo: rawTenant.deliveryInfo ? String(rawTenant.deliveryInfo) : '',
    aboutTitle: rawTenant.aboutTitle ? String(rawTenant.aboutTitle) : DEMO_TENANT_SETTINGS.aboutTitle,
    aboutText: rawTenant.aboutText ? String(rawTenant.aboutText) : DEMO_TENANT_SETTINGS.aboutText,
    adminUid: String(rawTenant.adminUid ?? ''),
    updatedAt: rawTenant.updatedAt,
  };

  const categoriesPath = `tenants/${tenantId}/categories`;
  const productsPath = `tenants/${tenantId}/products`;

  let catSnap;
  try {
    catSnap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'categories'), orderBy('order', 'asc'))
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, categoriesPath);
  }

  let prodSnap;
  try {
    prodSnap = await getDocs(
      query(collection(db, 'tenants', tenantId, 'products'), orderBy('order', 'asc'))
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, productsPath);
  }

  const categories: Category[] = catSnap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      name: String(data.name ?? ''),
      slug: String(data.slug ?? d.id),
      order: Number(data.order ?? 0),
      active: Boolean(data.active ?? true),
      createdAt: data.createdAt,
      updatedAt: data.updatedAt,
    };
  });

  const products: Product[] = prodSnap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      name: String(data.name ?? ''),
      description: String(data.description ?? ''),
      price: Number(data.price ?? 0),
      imageUrl: data.imageUrl ? String(data.imageUrl) : '',
      categoryId: String(data.categoryId ?? ''),
      featured: Boolean(data.featured ?? false),
      available: Boolean(data.available ?? true),
      order: Number(data.order ?? 0),
      createdAt: data.createdAt,
      updatedAt: data.updatedAt,
    };
  });

  const isEmptyCatalog = categories.length === 0 && products.length === 0;

  return {
    tenant,
    categories: isEmptyCatalog ? DEMO_CATEGORIES.map((c) => ({ ...c })) : categories,
    products: isEmptyCatalog ? DEMO_PRODUCTS.map((p) => ({ ...p })) : products,
    tenantExistsInDb: true,
    isUsingDemoCatalog: isEmptyCatalog,
  };
}

export function subscribeTenantData(
  tenantId: string,
  onData: (state: TenantSnapshotState) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const tenantRef = doc(db, 'tenants', tenantId);
  const categoriesRef = query(
    collection(db, 'tenants', tenantId, 'categories'),
    orderBy('order', 'asc')
  );
  const productsRef = query(
    collection(db, 'tenants', tenantId, 'products'),
    orderBy('order', 'asc')
  );

  let latestTenant: TenantConfig | null = null;
  let tenantExistsInDb = false;
  let latestCategories: Category[] = [];
  let latestProducts: Product[] = [];
  let readyTenant = false;
  let readyCats = false;
  let readyProds = false;

  const emit = () => {
    if (!readyTenant || !readyCats || !readyProds) return;
    if (!tenantExistsInDb || !latestTenant) {
      onData(getDemoFallbackState());
      return;
    }
    const isEmptyCatalog = latestCategories.length === 0 && latestProducts.length === 0;
    onData({
      tenant: latestTenant,
      categories: isEmptyCatalog ? DEMO_CATEGORIES.map((c) => ({ ...c })) : latestCategories,
      products: isEmptyCatalog ? DEMO_PRODUCTS.map((p) => ({ ...p })) : latestProducts,
      tenantExistsInDb: true,
      isUsingDemoCatalog: isEmptyCatalog,
    });
  };

  const unsubTenant = onSnapshot(
    tenantRef,
    (snap) => {
      readyTenant = true;
      if (!snap.exists()) {
        tenantExistsInDb = false;
        latestTenant = null;
      } else {
        tenantExistsInDb = true;
        const d = snap.data();
        latestTenant = {
          id: snap.id,
          name: String(d.name ?? DEMO_TENANT_SETTINGS.name),
          slug: String(d.slug ?? snap.id),
          logoUrl: d.logoUrl ? String(d.logoUrl) : '',
          whatsapp: String(d.whatsapp ?? DEMO_TENANT_SETTINGS.whatsapp),
          address: String(d.address ?? DEMO_TENANT_SETTINGS.address),
          openingHours: String(d.openingHours ?? DEMO_TENANT_SETTINGS.openingHours),
          instagram: d.instagram ? String(d.instagram) : '',
          deliveryInfo: d.deliveryInfo ? String(d.deliveryInfo) : '',
          aboutTitle: d.aboutTitle ? String(d.aboutTitle) : DEMO_TENANT_SETTINGS.aboutTitle,
          aboutText: d.aboutText ? String(d.aboutText) : DEMO_TENANT_SETTINGS.aboutText,
          adminUid: String(d.adminUid ?? ''),
          updatedAt: d.updatedAt,
        };
      }
      emit();
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, `tenants/${tenantId}`);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );

  const unsubCats = onSnapshot(
    categoriesRef,
    (snap) => {
      readyCats = true;
      latestCategories = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          name: String(data.name ?? ''),
          slug: String(data.slug ?? d.id),
          order: Number(data.order ?? 0),
          active: Boolean(data.active ?? true),
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        };
      });
      emit();
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, `tenants/${tenantId}/categories`);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );

  const unsubProds = onSnapshot(
    productsRef,
    (snap) => {
      readyProds = true;
      latestProducts = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          name: String(data.name ?? ''),
          description: String(data.description ?? ''),
          price: Number(data.price ?? 0),
          imageUrl: data.imageUrl ? String(data.imageUrl) : '',
          categoryId: String(data.categoryId ?? ''),
          featured: Boolean(data.featured ?? false),
          available: Boolean(data.available ?? true),
          order: Number(data.order ?? 0),
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        };
      });
      emit();
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, `tenants/${tenantId}/products`);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );

  return () => {
    unsubTenant();
    unsubCats();
    unsubProds();
  };
}

export interface UpdateTenantInput {
  name: string;
  logoUrl?: string;
  whatsapp: string;
  address: string;
  openingHours: string;
  instagram?: string;
  deliveryInfo?: string;
  aboutTitle?: string;
  aboutText?: string;
}

export async function updateTenantSettings(
  tenantId: string,
  input: UpdateTenantInput
): Promise<void> {
  const path = `tenants/${tenantId}`;
  const cleanName = clampString(input.name, 100);
  const cleanWhatsapp = clampString(input.whatsapp, 25);
  const cleanAddress = clampString(input.address, 220);
  const cleanHours = clampString(input.openingHours, 220);

  if (cleanName.length < 2) throw new Error('O nome da pizzaria deve ter pelo menos 2 caracteres.');
  if (cleanWhatsapp.length < 8 || !/^[0-9+()\-\s]+$/.test(cleanWhatsapp)) {
    throw new Error('Informe um número de WhatsApp válido.');
  }
  if (cleanAddress.length < 5) throw new Error('Informe um endereço completo.');
  if (cleanHours.length < 3) throw new Error('Informe o horário de funcionamento.');

  try {
    await updateDoc(doc(db, 'tenants', tenantId), {
      name: cleanName,
      logoUrl: clampString(input.logoUrl, 500),
      whatsapp: cleanWhatsapp,
      address: cleanAddress,
      openingHours: cleanHours,
      instagram: clampString(input.instagram, 100),
      deliveryInfo: clampString(input.deliveryInfo, 320),
      aboutTitle: clampString(input.aboutTitle, 140),
      aboutText: clampString(input.aboutText, 1500),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export interface CategoryInput {
  id?: string;
  name: string;
  slug?: string;
  order: number;
  active: boolean;
}

export async function saveCategory(tenantId: string, input: CategoryInput): Promise<string> {
  const name = clampString(input.name, 60);
  if (name.length < 2) throw new Error('O nome da categoria deve ter pelo menos 2 caracteres.');

  const slug = sanitizeId(input.slug || name).toLowerCase().slice(0, 60);
  const finalSlug = slug.length >= 2 ? slug : `cat-${Date.now()}`;
  const order = Math.max(0, Math.min(10000, Number(input.order) || 0));
  const isNew = !input.id;
  const docId = input.id ? input.id : `${finalSlug}-${Date.now().toString(36)}`;
  const path = `tenants/${tenantId}/categories/${docId}`;

  try {
    if (isNew) {
      await setDoc(doc(db, 'tenants', tenantId, 'categories', docId), {
        name,
        slug: finalSlug,
        order,
        active: Boolean(input.active),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'tenants', tenantId, 'categories', docId), {
        name,
        slug: finalSlug,
        order,
        active: Boolean(input.active),
        updatedAt: serverTimestamp(),
      });
    }
    return docId;
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteCategory(tenantId: string, categoryId: string): Promise<void> {
  const path = `tenants/${tenantId}/categories/${categoryId}`;
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'categories', categoryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface ProductInput {
  id?: string;
  name: string;
  description: string;
  price: number;
  imageUrl?: string;
  categoryId: string;
  featured: boolean;
  available: boolean;
  order: number;
}

export async function saveProduct(tenantId: string, input: ProductInput): Promise<string> {
  const name = clampString(input.name, 80);
  const description = clampString(input.description, 280);
  const price = Number(input.price);
  const imageUrl = clampString(input.imageUrl, 500);
  const categoryId = clampString(input.categoryId, 128);
  const order = Math.max(0, Math.min(10000, Number(input.order) || 0));

  if (name.length < 2) throw new Error('O nome do produto deve ter pelo menos 2 caracteres.');
  if (!Number.isFinite(price) || price < 0 || price > 10000) {
    throw new Error('Informe um preço válido entre R$ 0,00 e R$ 10.000,00.');
  }
  if (!categoryId || !/^[a-zA-Z0-9_-]+$/.test(categoryId)) {
    throw new Error('Selecione uma categoria válida.');
  }

  const isNew = !input.id;
  const docId = input.id ? input.id : `${sanitizeId(name).slice(0, 40)}-${Date.now().toString(36)}`;
  const path = `tenants/${tenantId}/products/${docId}`;

  try {
    if (isNew) {
      await setDoc(doc(db, 'tenants', tenantId, 'products', docId), {
        name,
        description,
        price: Number(price.toFixed(2)),
        imageUrl,
        categoryId,
        featured: Boolean(input.featured),
        available: Boolean(input.available),
        order,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'tenants', tenantId, 'products', docId), {
        name,
        description,
        price: Number(price.toFixed(2)),
        imageUrl,
        categoryId,
        featured: Boolean(input.featured),
        available: Boolean(input.available),
        order,
        updatedAt: serverTimestamp(),
      });
    }
    return docId;
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function toggleProductAvailability(
  tenantId: string,
  productId: string,
  available: boolean
): Promise<void> {
  const path = `tenants/${tenantId}/products/${productId}`;
  try {
    await updateDoc(doc(db, 'tenants', tenantId, 'products', productId), {
      available: Boolean(available),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteProduct(tenantId: string, productId: string): Promise<void> {
  const path = `tenants/${tenantId}/products/${productId}`;
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'products', productId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedDemoCatalogForTenant(tenantId: string): Promise<void> {
  const catBatch = writeBatch(db);
  for (const cat of DEMO_CATEGORIES) {
    catBatch.set(doc(db, 'tenants', tenantId, 'categories', cat.id), {
      name: cat.name,
      slug: cat.slug,
      order: cat.order,
      active: cat.active,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await catBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tenants/${tenantId}/categories`);
  }

  const prodBatch = writeBatch(db);
  for (const prod of DEMO_PRODUCTS) {
    prodBatch.set(doc(db, 'tenants', tenantId, 'products', prod.id), {
      name: prod.name,
      description: prod.description,
      price: prod.price,
      imageUrl: prod.imageUrl ?? '',
      categoryId: prod.categoryId,
      featured: prod.featured,
      available: prod.available,
      order: prod.order,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await prodBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tenants/${tenantId}/products`);
  }
}

export const BOOTSTRAP_OWNER_EMAIL = 'everton.a.correiaestudos@gmail.com';

export async function bootstrapTenantForOwner(
  tenantId: string,
  adminUid: string
): Promise<void> {
  const path = `tenants/${tenantId}`;
  try {
    await setDoc(doc(db, 'tenants', tenantId), {
      name: DEMO_TENANT_SETTINGS.name,
      slug: sanitizeId(tenantId).toLowerCase(),
      logoUrl: DEMO_TENANT_SETTINGS.logoUrl ?? '',
      whatsapp: DEMO_TENANT_SETTINGS.whatsapp,
      address: DEMO_TENANT_SETTINGS.address,
      openingHours: DEMO_TENANT_SETTINGS.openingHours,
      instagram: DEMO_TENANT_SETTINGS.instagram ?? '',
      deliveryInfo: DEMO_TENANT_SETTINGS.deliveryInfo ?? '',
      aboutTitle: DEMO_TENANT_SETTINGS.aboutTitle ?? '',
      aboutText: DEMO_TENANT_SETTINGS.aboutText ?? '',
      adminUid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  await seedDemoCatalogForTenant(tenantId);
}


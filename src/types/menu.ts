export interface TenantConfig {
  id: string;
  name: string;
  slug: string;
  logoUrl?: string;
  whatsapp: string;
  address: string;
  openingHours: string;
  instagram?: string;
  deliveryInfo?: string;
  aboutTitle?: string;
  aboutText?: string;
  adminUid: string;
  updatedAt?: unknown;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  order: number;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProductVariant {
  label: string;
  price: number;
}

export interface Product {
  id: string;
  name: string;
  description: string;
  price: number;
  variants?: ProductVariant[];
  imageUrl?: string;
  categoryId: string;
  featured: boolean;
  available: boolean;
  order: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

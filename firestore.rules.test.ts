/**
 * Security Rules Verification Spec — "Dirty Dozen" Payloads
 * Este arquivo documenta os cenários de ataque validados contra firestore.rules.
 */

export interface DirtyDozenScenario {
  id: number;
  name: string;
  targetPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenScenario[] = [
  {
    id: 1,
    name: 'Unauthenticated tenant settings update',
    targetPath: 'tenants/forno-27',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { name: 'Hacked Pizza' },
  },
  {
    id: 2,
    name: 'Cross-tenant hijack by admin of another pizzeria',
    targetPath: 'tenants/forno-27/products/margherita',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { price: 0.01 },
  },
  {
    id: 3,
    name: 'Self-privilege escalation mutating adminUid',
    targetPath: 'tenants/forno-27',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { adminUid: 'attacker-uid-999' },
  },
  {
    id: 4,
    name: 'Public tenant creation attempt',
    targetPath: 'tenants/rogue-tenant',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { name: 'Rogue', slug: 'rogue', adminUid: 'attacker-uid-999' },
  },
  {
    id: 5,
    name: 'Tenant collection scraping (list /tenants)',
    targetPath: 'tenants',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Shadow ghost field injection on product',
    targetPath: 'tenants/forno-27/products/margherita',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { name: 'Margherita', isVerified: true },
  },
  {
    id: 7,
    name: 'Orphaned product with non-existent categoryId',
    targetPath: 'tenants/forno-27/products/orphan-item',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { name: 'Orphan', categoryId: 'missing-cat', price: 50 },
  },
  {
    id: 8,
    name: 'Type/value poisoning with negative price',
    targetPath: 'tenants/forno-27/products/margherita',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { price: -10 },
  },
  {
    id: 9,
    name: 'Oversized description exhaustion (>280 chars)',
    targetPath: 'tenants/forno-27/products/margherita',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { description: 'x'.repeat(500) },
  },
  {
    id: 10,
    name: 'Document ID poisoning with invalid characters',
    targetPath: 'tenants/forno-27/products/invalid id!',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { name: 'Bad ID' },
  },
  {
    id: 11,
    name: 'Client-forged timestamp bypassing request.time',
    targetPath: 'tenants/forno-27/categories/tradicionais',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { name: 'Tradicionais', createdAt: '2020-01-01T00:00:00Z' },
  },
  {
    id: 12,
    name: 'Immutable createdAt mutation during product update',
    targetPath: 'tenants/forno-27/products/margherita',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { createdAt: '2021-01-01T00:00:00Z' },
  },
];

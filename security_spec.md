# Security Specification & Payload-First TDD (`tenants` Multi-Tenant Architecture)

## 1. Data Invariants
1. **Strict Tenant Isolation**: Every category and product lives inside `/tenants/{tenantId}/...`. No admin can write to another tenant's document or subcollections (`adminUid == request.auth.uid`).
2. **Immutable Ownership (`adminUid`)**: No client can create or delete `/tenants/{tenantId}` documents, nor modify `adminUid` on update.
3. **No Tenant Enumeration**: `allow list` on `/tenants` is strictly `false` so visitors and attackers cannot scrape all tenants on the platform.
4. **Strict Schema & Boundary Enforcement**: Every write validates required/allowed keys (`hasAll`, `hasOnly`, `affectedKeys().hasOnly()`), string `.size()` bounds, numeric ranges (`price >= 0 && price <= 10000`), and server-side timestamps (`request.time`).
5. **Relational Integrity**: Creating or updating a product requires `exists(/databases/$(database)/documents/tenants/$(tenantId)/categories/$(incoming().categoryId))`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Write**: Anonymous visitor attempts `update` on `/tenants/forno-27` -> `PERMISSION_DENIED`.
2. **Cross-Tenant Hijack**: Authenticated admin of `pizzaria-b` attempts `update` on `/tenants/forno-27` -> `PERMISSION_DENIED`.
3. **Self-Privilege Escalation (`adminUid` mutation)**: Admin of `forno-27` attempts to change `adminUid` on `/tenants/forno-27` -> `PERMISSION_DENIED`.
4. **Public Tenant Creation**: Authenticated user attempts `create` on `/tenants/new-shop` -> `PERMISSION_DENIED`.
5. **Tenant Collection Scraping (`list` /tenants)**: Visitor or authenticated user queries `collection(db, 'tenants')` -> `PERMISSION_DENIED`.
6. **Shadow/Ghost Field Injection**: Admin of `forno-27` sends `{ ...validProduct, isVerified: true }` -> `PERMISSION_DENIED`.
7. **Orphaned Product (Invalid `categoryId`)**: Admin of `forno-27` creates product with `categoryId: "non-existent-cat"` -> `PERMISSION_DENIED`.
8. **Type Poisoning (`price` as string or negative)**: Admin sends `price: -50` or `price: "100"` -> `PERMISSION_DENIED`.
9. **Resource Exhaustion (Oversized string)**: Admin sends `description` with 5000 chars (> 280) -> `PERMISSION_DENIED`.
10. **ID Poisoning**: Write attempt to `/tenants/forno-27/products/bad id with spaces!` -> `PERMISSION_DENIED`.
11. **Timestamp Forgery**: Admin sends `createdAt` or `updatedAt` != `request.time` -> `PERMISSION_DENIED`.
12. **Immutable `createdAt` Mutation**: Admin updates product and alters `createdAt` -> `PERMISSION_DENIED`.

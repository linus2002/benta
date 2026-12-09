# Palengke — Multi-Vendor Marketplace: Architecture & Roadmap

> Working name: **Palengke** (Filipino for "public market"). Rename via `src/config/site.ts`.

## 1. Repository analysis (starting point)

The repository was empty (no existing code to preserve). The platform is a greenfield
build on:

| Concern | Choice | Notes |
|---|---|---|
| Framework | Next.js 16 (App Router, Turbopack), React 19, TypeScript | `proxy.ts` replaces middleware; async `params`/`cookies()` |
| Styling | Tailwind CSS v4 + shadcn/ui (Base UI primitives) | Poppins font, neutral palette, one brand accent |
| Database | PostgreSQL 17 | Dev: `embedded-postgres` (no Docker needed). Prod: any Postgres (`DATABASE_URL`) |
| ORM | Prisma 7 (`prisma-client` generator + `@prisma/adapter-pg`) | Migrations in `prisma/migrations` |
| Validation | Zod 4 | Shared by server actions, route handlers, and forms |
| Auth | First-party session auth (DB sessions, hashed tokens, bcrypt) | RBAC + granular admin permissions |
| Realtime | Server-Sent Events + PostgreSQL `LISTEN/NOTIFY` | Works across instances without a separate WS server |
| Payments | `PaymentProvider` abstraction | PayMongo (GCash, Maya, cards, bank/online banking), COD; sandbox provider for dev only |
| Storage | `StorageProvider` abstraction | Local disk (dev), S3-compatible (R2/S3/Spaces) for prod |
| Couriers | `CourierProvider` abstraction | In-house delivery partners + adapters for PH couriers (J&T, LBC, Ninja Van, Flash) |
| AI | `AIProvider` abstraction | Claude (Anthropic API) when `ANTHROPIC_API_KEY` set; deterministic catalog-search fallback |
| Maps | `MapProvider` abstraction | Mapbox when token set; Google Maps deep-link fallback |
| Notifications | `NotificationService` + channel dispatchers | In-app (DB + SSE), email/SMS/push interfaces |

## 2. System architecture

```
┌──────────────────────── Next.js app (single deployable) ────────────────────────┐
│  app/(market)    public storefront: home, search, product, store, live, feed    │
│  app/account     buyer dashboard: orders, returns, wishlist, addresses, loyalty │
│  app/seller      seller center: products, inventory, orders, promos, analytics  │
│  app/rider       delivery partner: assignments, status, POD, earnings          │
│  app/admin       control center: users, sellers, moderation, finance, config    │
│  app/api/*       route handlers: SSE streams, webhooks, uploads, cron, AI       │
│                                                                                  │
│  server/<module>/  domain services  ← the ONLY layer that touches Prisma        │
│     auth · catalog · cart · checkout · orders · payments · shipping · chat ·     │
│     notifications · reviews · promotions · loyalty · social · live · groupbuy · │
│     pricewatch · ai · admin · analytics · audit                                  │
│  lib/integrations/  provider adapters (payments, storage, couriers, ai, maps)   │
└──────────────────────────────────────┬───────────────────────────────────────────┘
                                       │ Prisma (pg adapter)
                                ┌──────▼──────┐  LISTEN/NOTIFY → SSE fan-out
                                │ PostgreSQL  │
                                └─────────────┘
```

### Layering rules
1. **Pages/components never import Prisma.** They call `server/*` services (server components) or
   server actions in `server/*/actions.ts`.
2. **Every service entry point validates input with Zod and authorizes the actor** via
   `requireUser()`, `requireRole()`, `requireStoreAccess()`, or `requireAdminPermission()`.
3. **Money is stored as integer centavos** (`Int`) — never floats.
4. **Multi-row business operations run inside `prisma.$transaction`** (checkout, payment capture,
   refunds, payouts, stock moves).
5. **Integrations are behind interfaces** in `lib/integrations/*`, selected by env configuration.
6. **Demo data lives only in `prisma/seed/`** and is flagged with `isDemo = true` on users/stores,
   so it can be purged with `npm run db:purge-demo`.

## 3. Domain model (summary)

```
User ─┬─ Profile, Address[], Session[], Role (BUYER|SELLER|RIDER|ADMIN, multi)
      ├─ AdminMembership → AdminRole → permissions[]
      ├─ Store (owner) ─┬─ StoreStaff[] (role: MANAGER|STAFF, permissions)
      │                 ├─ Product[] ─┬─ ProductImage[], ProductVariant[] (SKU, barcode, stock)
      │                 │             ├─ ProductSpec[], ProductQuestion[], PriceHistory[]
      │                 │             └─ AuthenticityRecord
      │                 ├─ Voucher[], Promotion[], Livestream[], StoreFollower[]
      │                 └─ Payout[], LedgerEntry[] (earnings)
      ├─ Cart → CartItem[] (variant)
      ├─ Checkout (one payment, idempotency key) → Order[] (one per store) → OrderItem[]
      │      Order → Shipment → ShipmentEvent[], DeliveryAssignment (rider), ProofOfDelivery
      │      Order → ReturnRequest → Refund ; Order → Dispute
      ├─ Payment → PaymentEvent[] (webhook dedupe)
      ├─ Review (verified via OrderItem) → ReviewMedia[], ReviewVote[], SellerReply
      ├─ Conversation ↔ Message[] (attachments, product/order refs, read receipts)
      ├─ Notification[], PriceWatch[], Wishlist → WishlistItem[]
      ├─ Post (social) → PostLike[], PostComment[] ; Collection → CollectionItem[]
      ├─ GroupBuy → GroupBuyParticipant[]
      └─ LoyaltyAccount (per store) → LoyaltyTransaction[] ; Referral
AuditLog, PlatformSetting, CommissionRule, Category (tree), Brand, Courier, FraudReport
```

## 4. Key workflows

### Checkout (idempotent, with inventory reservation)
1. Client sends `idempotencyKey` (UUID generated when checkout page opens).
2. Transaction:
   - If a `Checkout` with that key exists for the user, return it (safe retry).
   - For each item: `UPDATE ProductVariant SET stock = stock - q, reserved = reserved + q WHERE id = ? AND stock >= q`.
     Zero rows updated → abort with "out of stock".
   - Validate & lock vouchers (usage count check inside the transaction).
   - Create `Checkout`, one `Order` per store, `OrderItem`s snapshotting price/name/variant.
3. Payment:
   - **COD** → orders move to `TO_PROCESS` immediately; reservation committed.
   - **Online** → `PaymentProvider.createIntent()` → redirect. Orders stay `PENDING_PAYMENT`
     with `reservationExpiresAt` (30 min).
4. Webhook (`/api/webhooks/payments/[provider]`): verify signature → dedupe on `PaymentEvent.providerEventId`
   → mark paid → orders `TO_PROCESS`. Expired unpaid checkouts are released by the
   `/api/cron/release-reservations` job (stock returned).

### Order lifecycle
`PENDING_PAYMENT → TO_PROCESS → READY_TO_SHIP → SHIPPED → DELIVERED → COMPLETED`
with branches `CANCELLED`, `RETURN_REQUESTED → RETURNED → REFUNDED`, and `FAILED_DELIVERY`.
Transitions are enforced by a state machine in `server/orders/state.ts` (pure, unit-tested).

### Seller earnings
On `COMPLETED`: ledger credit = item subtotal − platform commission (resolved by
`CommissionRule` precedence: store override → category → default). Payouts debit the ledger;
admins approve payouts.

## 5. Security
- bcrypt (cost 12) password hashing; session tokens are 32 random bytes, stored as SHA-256 hash.
- `httpOnly`, `secure`, `sameSite=lax` cookies; session rotation on login; logout invalidates.
- `proxy.ts` does optimistic cookie gating; **authoritative checks happen in services**.
- Rate limiting (DB-backed sliding window, `RateLimit` table) on auth, checkout, chat, AI.
- Uploads: size limits, magic-byte MIME sniffing, random keys, no user-controlled paths.
- Server Actions get Next's built-in origin check; route handlers that mutate verify origin.
- Webhooks: HMAC signature verification, replay window, idempotent processing.
- AuditLog for every admin action and sensitive seller action.
- Customer PII (addresses/phones) only visible to the order's seller/rider while the order is active.

## 6. Roadmap

| Phase | Scope | Status |
|---|---|---|
| 1 | Auth, roles, profiles, full DB schema, seed data, app shells | Done |
| 2 | Homepage, categories, search & filters, product detail, stores | Done |
| 3 | Cart, checkout, orders, payments (COD + provider abstraction) | Done (sandbox + PayMongo adapter; live keys via env) |
| 4 | Seller center: products/variants/inventory, order processing, store settings | Done |
| 5 | Delivery partner app, shipments, tracking, POD | Done (in-house riders; 3rd-party couriers via adapters/manual tracking) |
| 6 | Messaging (SSE), notifications, reviews & ratings | Done |
| 7 | Vouchers/promotions, loyalty, live, social, group buy, price tracking, compare, AI, authenticity | Done |
| 8 | Admin control center, analytics, audit logs | Done |
| 9 | Hardening, tests, perf, deployment | Unit tests + smoke scripts + lint/tsc/build; deployment pending |

`docs/STATUS.md` tracks what is implemented vs pending, per feature.

### Area layout (added during build)
- `src/server/<domain>/` services (no Next imports where scripts use them); `src/server/actions/<area>.ts` server actions = auth guard + zod parse + service call + revalidate.
- Page guards live apart from services: `seller/page.ts` (`sellerPage(perm)`), `rider/page.ts` (`riderPage`), `auth/guards.ts` (`requireAdminPage(perm)` → `/admin/forbidden`).
- Admin services: `admin/people.ts` (users, stores, riders, roles), `admin/ops.ts` (catalog moderation, categories/commission, orders, refunds, payouts, disputes), `admin/platform.ts` (dashboard, reports, moderation, vouchers/banners, couriers, audit, settings).
- Money movements are append-only ledger rows: payout requests debit immediately; rejected payouts re-credit with an ADJUSTMENT row; refunds after earnings post a REFUND_DEBIT.

# Build status (updated 2026-12-09)

## Running locally
1. `npm install`
2. Terminal A: `npm run db:start` (embedded PostgreSQL 18, UTF-8, port **54330**; port 54329 is taken by another project)
3. `npx prisma migrate deploy && npm run db:seed` (already done once; seed skips if demo data exists)
4. Terminal B: `npm run dev`. Demo logins use password `Password123`: admin@/seller1@/buyer1@/rider1@palengke.test

## Dev QA helpers
- `npx tsx scripts/dev-session.ts buyer1@palengke.test` prints a `plk_session=…` cookie for curl (dev only, demo users only)
- `npx tsx --conditions=react-server scripts/smoke-checkout.ts` exercises checkout → sandbox webhook → COD end to end
- `npx tsx --conditions=react-server scripts/smoke-seller.ts` (catalog) and `scripts/smoke-seller-ops.ts` (live, payout, staff; set `SELLER_COOKIE` to also render the live control room). Both clean up after themselves
- `npx tsx --conditions=react-server scripts/smoke-assistant.ts` tests the assistant's parsing + fallback, and one real Claude call when a key is set

## Notes on Next 16 `cacheComponents`
- No `export const dynamic`; pages that read the clock/DB call `await io()` first; `loading.tsx` per route group gives streaming boundaries
- Client components using `usePathname`/`useSearchParams` must sit inside `<Suspense>`
- `instantInsights.validationLevel: "manual-warning"` keeps uncached-data warnings non-fatal in dev

## Done
- Foundation: Prisma schema + migrations (incl. `RiderProfile.documents`), demo seed (`isDemo`), auth/RBAC, rate limiter, audit log, realtime SSE hub, notifications
- Domain services: catalog, cart, checkout, payments (sandbox + PayMongo, webhook dedupe), orders/returns/disputes, shipping, live, group buy, social, chat, reviews, engagement
- Route handlers: payments webhook, realtime SSE, cron, uploads, private file serving (`docs/` uploads readable only by owner + admins)
- Buyer UI: home, search/category/flash deals, product, store, compare, cart, checkout, sandbox pay page, receipt, account area (orders, returns, disputes, reviews, wishlist, price alerts, vouchers, loyalty, referrals, addresses, settings, collections, seller/rider applications), messages, notifications, track, verify, help
- Live shopping (`/live`, `/live/[id]`: hls.js player with "not connected" fallback, realtime chat/viewers/pins/vouchers)
- Group buys (`/group-buys`, `/group-buys/[id]`: join with variant/qty/address, invite link `?ref=`, leave)
- Social feed (`/feed`, `/feed/[id]`: composer with photo upload + product tags, likes, comments, delete, cursor paging)
- AI assistant (`/assistant`): catalog retrieval → one Claude call with structured output picking from candidates (`ANTHROPIC_MODEL`, default `claude-opus-5-5`, server-side refusal fallback); deterministic fallback when no key. Signed-in chats persist in `AiConversation`

- Seller Center (`/seller`): dashboard + to-dos, products (variant editor, CSV import, approval-aware publish), inventory, orders/shipping/returns, chat inbox, Q&A, reviews, vouchers, promotions (flash/bundle/BOGO), group buys, live (schedule + control room: go live, pin, voucher drop, realtime chat), analytics (7/30/90d), finance (ledger, payout requests), settings + staff permissions. Store switcher for multi-store/staff users; per-section staff permissions enforced in pages and actions

- Rider app (`/rider`, mobile-first): online toggle (with location), offers (first accept wins), active deliveries with Google Maps/Waze deep links and call buttons, status steps (picked up → out for delivery, failed attempt with reason, re-attempt), proof of delivery (photo + recipient + GPS), earnings + payout requests. `scripts/smoke-rider.ts` runs the whole flow (set `RIDER_COOKIE` to also render pages)

- Admin center (`/admin`): overview + work queue, users (suspend/ban/reinstate, signs out), sellers (verify docs, approve/reject/suspend, official badge, commission override), riders (approve grants RIDER, reject, suspend), product moderation, categories + commission rules, orders (cancel with auto-refund, partial refunds), disputes (review / buyer with refund / seller completes order), payments, refunds (retry failed, mark COD refunds sent), payouts (approve / paid with reference / reject re-credits), platform vouchers + banners, couriers, reports & fraud (dismiss / remove / suspend, closes duplicates), review/post moderation, audit log, settings (payment methods, approvals, windows, site notice), admin roles. Every page is gated by its admin permission; sidebar shows only permitted areas. `scripts/smoke-admin.ts` covers the write paths
- Settings now take effect: `sellers.requireApproval` (onboarding) and `platform.maintenanceMessage` (site-wide notice)

- Quality: `npm test` (vitest: order state machine, voucher/pricing, shipping rates, money, CSV, assistant parsing, review scoring), `npm run lint` and `npm run typecheck` clean
- `npm run db:purge-demo` dry-runs removal of all demo users/stores/products and dependent rows (FK-walk, one transaction); `-- --yes` commits. Refuses if real users have orders with demo stores (`--include-real-orders` to override). Platform config (categories, couriers, roles, settings, banners) is kept

## Next up
1. Production deploy: managed Postgres, object storage for uploads, live PayMongo/courier/SMS/email keys, `ANTHROPIC_API_KEY` for the assistant, cron hitting `/api/cron`
2. Live video ingest: sellers currently paste an HLS playback URL from their provider (Mux/Cloudflare/IVS)

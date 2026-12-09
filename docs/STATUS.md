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
- `SELLER_COOKIE=… npx tsx --conditions=react-server scripts/smoke-growth.ts` covers SMS codes, reset links, the COD verified-phone rule, courier sandbox booking + sync, the signed courier webhook, search typo correction, robots/sitemap/JSON-LD and waybills
- `npx tsx --conditions=react-server scripts/smoke-trust.ts` covers fraud scoring + risk queue, error grouping/alerts, browser error intake, push queuing and recommendations
- `npm run test:e2e` runs Playwright browser journeys (guest search, COD checkout, register → forgot/reset password, SMS login, seller bulk/waybills, admin risk/errors, PWA install + offline) against the dev server on :3100. Needs `npx playwright install chromium` once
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

- Account recovery + phone: `/forgot-password` → emailed reset link (30 min, single use, hashed at rest, signs out all devices); SMS code login tab on `/login`; mobile verification in Account settings. Codes live in `VerificationCode` (6 digits, 10 min, 5 tries, 60 s resend cooldown). Without an email/SMS provider in development the code/link is shown on screen, labelled dev-only; in production a missing provider is an error
- COD needs an SMS-verified mobile number (`checkout.codRequiresVerifiedPhone`, admin switch in Settings). Demo accounts are pre-verified
- Search: synonyms (Filipino ↔ English, `src/lib/search-terms.ts`), plural folding, whole-word ranking, typo correction from catalog words ("cofee" → "coffee", shown as "Showing results for…"). Uses Postgres `pg_trgm` + `fuzzystrmatch` (migrations enable them). Suggestions share the same ranking
- SEO: `robots.txt` (private areas + search blocked; set `APP_ENV=production` only on the live site), `sitemap.xml` (products/stores/categories with images, built per request), canonical links, Open Graph/Twitter cards, default share image, JSON-LD (Product with price/stock/rating, BreadcrumbList, Store, Organization, WebSite search). Account/seller/rider/checkout pages are noindex
- Couriers: Lalamove API v3 adapter (quotation → order, status polling, cancel; same-city same-day only, off until keys are set and an admin enables it). J&T/LBC/Ninja Van/Flash are partner-only APIs: manual tracking number in production, simulated sandbox courier in development (`SBX-` tracking, moves to delivered in ~8 min). `courier-sync` cron job polls booked parcels; signed webhook `/api/webhooks/couriers/[code]` accepts partner updates (forward-only, idempotent). Printable 4×6" waybills with Code 128 barcodes, bulk "Arrange shipment" and bulk waybill printing; cancelling an order cancels the courier pickup

- Fraud scoring (`src/server/fraud`): every order is scored at placement with explainable reasons (new account, large COD, past failed deliveries, checkout velocity, phone/address or public IP shared with other accounts, bulk quantity, heavy vouchers). Never blocks a sale: high-risk orders alert admins and appear in Admin → Order risk (mark safe / cancel / cancel + suspend); sellers see a "call to confirm" banner on flagged COD orders; admin user pages list linked accounts. Reviews from accounts linked to the seller's team are flagged for moderation
- Error monitoring (`src/server/monitoring`): server render/route errors (`instrumentation.ts` onRequestError), server actions, cron jobs and browser errors (`/api/errors`) are grouped by cause in Admin → Errors with counts, users affected, latest context and stack. New errors and regressions alert admins in-app (and `ALERT_WEBHOOK_URL` for Slack/Discord), at most hourly per error. Friendly error pages (`error.tsx`, `global-error.tsx`) with retry and a reference code
- Recommendations: weighted interest profile (purchases > wishlist > follows > searches > views, 21-day half-life) with store diversity, never re-recommends past purchases; "Customers also bought" (co-purchase) on product pages; "Frequently bought together" in the cart
- Installable app + push: web manifest, app icons, offline page and service worker (network-first, private areas never cached); Web Push (VAPID) for every in-app notification on devices the user turned on in Account → Settings → This device (iPhone: after Add to Home Screen)

## Next up
1. Production deploy: managed Postgres (with `pg_trgm` + `fuzzystrmatch`), object storage for uploads, live PayMongo/Lalamove/SMS (Semaphore)/email (Resend) keys, `COURIER_WEBHOOK_SECRET`, VAPID keys (`npx web-push generate-vapid-keys`), optional `ALERT_WEBHOOK_URL`, `APP_ENV=production`, `ANTHROPIC_API_KEY` for the assistant, cron hitting `/api/cron` (include `courier-sync` every 5 min)
2. Courier partner accounts for J&T / LBC / Ninja Van / Flash (or an aggregator) to replace manual tracking numbers; they post to the signed webhook
3. Live video ingest: sellers currently paste an HLS playback URL from their provider (Mux/Cloudflare/IVS)

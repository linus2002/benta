/**
 * Demo seed. Safe to re-run: it refuses to run if demo data already exists
 * (use `npm run db:reset` for a clean slate). Never run against production
 * unless you intend to load demo data (requires SEED_ALLOW_PRODUCTION=1).
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import bcrypt from "bcryptjs";
import { PrismaClient, type Prisma } from "../../src/generated/prisma/client";
import { BRANDS, CATEGORIES, DEMO_PASSWORD, PRODUCTS, STORES, img } from "./data";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
const days = (n: number) => new Date(Date.now() + n * 86400_000);
let rngState = 42;
const rnd = () => ((rngState = (rngState * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
const peso = (p: number) => Math.round(p * 100);

function cartesian(options: Record<string, string[]>): Record<string, string>[] {
  const entries = Object.entries(options);
  return entries.reduce<Record<string, string>[]>((acc, [k, vals]) => acc.flatMap((a) => vals.map((v) => ({ ...a, [k]: v }))), [{}]);
}

async function main() {
  if (process.env.NODE_ENV === "production" && !process.env.SEED_ALLOW_PRODUCTION) throw new Error("Refusing to seed demo data in production.");
  if (await db.user.count({ where: { isDemo: true } })) {
    console.log("Demo data already present — skipping. Run `npm run db:reset` to reseed.");
    return;
  }
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  console.log("Seeding platform config…");

  await db.courier.createMany({
    data: [
      { code: "INHOUSE", name: "Palengke Riders", baseFee: 4500, perKgFee: 1500, interIslandSurcharge: 0, etaDaysMin: 1, etaDaysMax: 2 },
      { code: "JNT", name: "J&T Express", baseFee: 3800, perKgFee: 2000, interIslandSurcharge: 6000, etaDaysMin: 2, etaDaysMax: 5, trackingUrl: "https://www.jtexpress.ph/trajectoryQuery?billCode={tracking}" },
      { code: "LBC", name: "LBC Express", baseFee: 6500, perKgFee: 2500, interIslandSurcharge: 5000, etaDaysMin: 2, etaDaysMax: 4 },
      { code: "NINJAVAN", name: "Ninja Van", baseFee: 4000, perKgFee: 1800, interIslandSurcharge: 7000, etaDaysMin: 3, etaDaysMax: 6 },
      { code: "FLASH", name: "Flash Express", baseFee: 3600, perKgFee: 1900, interIslandSurcharge: 6500, etaDaysMin: 2, etaDaysMax: 5 },
      // Same-city on-demand; inactive until LALAMOVE_API_KEY/SECRET are configured and an admin switches it on.
      { code: "LALAMOVE", name: "Lalamove", baseFee: 12000, perKgFee: 1000, interIslandSurcharge: 0, etaDaysMin: 0, etaDaysMax: 0, isActive: false, trackingUrl: null },
    ],
  });

  const superRole = await db.adminRole.create({ data: { name: "Super Admin", description: "Full access", permissions: ["*"] } });
  await db.adminRole.create({ data: { name: "Support", description: "Orders, disputes and moderation", permissions: ["dashboard.view", "orders.manage", "disputes.manage", "content.moderate", "users.manage", "finance.refunds"] } });
  await db.adminRole.create({ data: { name: "Finance", description: "Payments, payouts and commissions", permissions: ["dashboard.view", "finance.view", "finance.payouts", "finance.refunds", "finance.commissions"] } });

  // ── Categories & brands
  const catIds: Record<string, string> = {};
  for (const [i, c] of CATEGORIES.entries()) {
    const parent = await db.category.create({ data: { slug: c.slug, name: c.name, icon: c.icon, sortOrder: i, commissionBps: c.commissionBps, imageUrl: img(c.slug, c.name, 400) } });
    catIds[c.slug] = parent.id;
    for (const [j, ch] of c.children.entries()) {
      const child = await db.category.create({ data: { slug: ch.slug, name: ch.name, parentId: parent.id, sortOrder: j, commissionBps: ch.commissionBps, requiresAuthenticity: ch.requiresAuthenticity ?? false, imageUrl: img(ch.slug, ch.name, 400) } });
      catIds[ch.slug] = child.id;
    }
  }
  await db.commissionRule.create({ data: { name: "Default platform fee", rateBps: 500, isDefault: true } });
  for (const c of CATEGORIES) if (c.commissionBps) await db.commissionRule.create({ data: { name: `${c.name} fee`, categoryId: catIds[c.slug], rateBps: c.commissionBps } });
  const brandIds: Record<string, string> = {};
  for (const b of BRANDS) brandIds[b] = (await db.brand.create({ data: { slug: slugify(b), name: b } })).id;

  // ── Users
  console.log("Seeding users…");
  const mkUser = (email: string, name: string, roles: ("BUYER" | "SELLER" | "RIDER" | "ADMIN")[], extra: Partial<Prisma.UserCreateInput> = {}) =>
    db.user.create({
      data: { email, name, passwordHash, roles, isDemo: true, emailVerified: new Date(), avatarUrl: img("avatar-" + email, name.split(" ").map((p) => p[0]).join(""), 160), profile: { create: {} }, cart: { create: {} }, wishlists: { create: { name: "Favorites" } }, ...extra },
    });

  const admin = await mkUser("admin@palengke.test", "Ana Admin", ["ADMIN", "BUYER"]);
  await db.adminMembership.create({ data: { userId: admin.id, roleId: superRole.id } });

  const sellers: Record<string, { id: string }> = {};
  const sellerNames = ["Miguel Santos", "Bea Reyes", "Carlo Dizon", "Isabel Cruz", "Rafael Lim", "Joy Bautista", "Paolo Villanueva"];
  for (let i = 1; i <= 7; i++) sellers[`seller${i}`] = await mkUser(`seller${i}@palengke.test`, sellerNames[i - 1], ["SELLER", "BUYER"]);

  const buyerNames = ["Juan Dela Cruz", "Maria Clara Santos", "Jose Rizal Mercado", "Andrea Ramos", "Kevin Tan"];
  const buyers = [];
  const cities = [
    { city: "Quezon City", province: "Metro Manila", region: "NCR", barangay: "Diliman", postalCode: "1101" },
    { city: "Cebu City", province: "Cebu", region: "Region VII", barangay: "Lahug", postalCode: "6000" },
    { city: "Davao City", province: "Davao del Sur", region: "Region XI", barangay: "Poblacion", postalCode: "8000" },
    { city: "Makati", province: "Metro Manila", region: "NCR", barangay: "Poblacion", postalCode: "1210" },
    { city: "Baguio", province: "Benguet", region: "CAR", barangay: "Session Road", postalCode: "2600" },
  ];
  for (let i = 1; i <= 5; i++) {
    const u = await mkUser(`buyer${i}@palengke.test`, buyerNames[i - 1], ["BUYER"], { phone: `0917000000${i}`, phoneVerifiedAt: new Date() });
    const c = cities[i - 1];
    await db.address.create({ data: { userId: u.id, label: "Home", recipient: u.name, phone: `0917000000${i}`, line1: `${10 + i} Mabini St.`, ...c, isDefault: true } });
    buyers.push(u);
  }
  // referral link: buyer2 referred by buyer1
  await db.user.update({ where: { id: buyers[1].id }, data: { referredById: buyers[0].id } });

  const riders = [];
  const riderNames = ["Ramon Aquino", "Lito Garcia", "Nestor Flores"];
  const riderAreas = ["Makati", "Quezon City", "Cebu City"];
  for (let i = 1; i <= 3; i++) {
    const r = await mkUser(`rider${i}@palengke.test`, riderNames[i - 1], ["RIDER", "BUYER"], { phone: `0918000000${i}`, phoneVerifiedAt: new Date() });
    await db.riderProfile.create({ data: { userId: r.id, vehicleType: "MOTORCYCLE", plateNumber: `NAB ${1000 + i}`, licenseNumber: `N01-23-${450000 + i}`, serviceArea: riderAreas[i - 1], isApproved: true, isOnline: i !== 3, rating: 4.8, ratingCount: 50 + i * 10 } });
    riders.push(r);
  }

  // ── Stores
  console.log("Seeding stores & products…");
  const storeIds: Record<string, string> = {};
  for (const s of STORES) {
    const st = await db.store.create({
      data: {
        slug: s.slug, name: s.name, description: s.desc, ownerId: sellers[s.owner].id, status: "ACTIVE", isOfficial: s.isOfficial,
        city: s.city, province: s.province, businessAddress: `${s.city}, ${s.province}`, businessType: "SOLE_PROPRIETOR", businessName: s.name,
        logoUrl: img("logo-" + s.slug, s.name.split(" ").slice(0, 2).map((w) => w[0]).join(""), 200),
        coverUrl: `/img/ph/cover-${s.slug}?w=1200&h=360`,
        policies: "Returns accepted within 7 days of delivery for defective or wrong items. Items must be unused with original packaging.",
        announcement: s.isOfficial ? "Free shipping on orders over ₱999 this month!" : null,
        responseRate: 0.9 + rnd() * 0.1, verifiedAt: new Date(), isDemo: true,
        loyaltyProgram: { create: { isEnabled: true } },
      },
    });
    storeIds[s.slug] = st.id;
  }
  // seller4 has a staff member (seller5 helps Tala Beauty with orders & chat)
  await db.storeStaff.create({ data: { storeId: storeIds["tala-beauty"], userId: sellers.seller5.id, role: "STAFF", permissions: ["orders", "chat"] } });

  const productRecords: { id: string; storeId: string; slug: string; basePrice: number; variants: { id: string; price: number; name: string }[]; name: string; image: string; categorySlug: string }[] = [];
  for (const [idx, p] of PRODUCTS.entries()) {
    const slug = slugify(p.name) + "-" + (1000 + idx);
    const combos = p.options ? cartesian(p.options) : [{}];
    const base = peso(p.price);
    const variantsData = combos.map((combo, i) => {
      const name = Object.values(combo).join(" / ") || "Default";
      // small price step for larger sizes/packs
      const bump = /XL|2 cameras|100ml|Large|44|43/.test(name) ? Math.round(base * 0.08 / 100) * 100 : 0;
      return {
        sku: `${slugify(p.store).slice(0, 4).toUpperCase()}-${1000 + idx}-${i + 1}`,
        barcode: `480${String(1000000000 + idx * 100 + i).padStart(10, "0")}`,
        name, options: combo, price: base + bump, compareAtPrice: p.compare ? peso(p.compare) + bump : null,
        stock: p.stock ?? Math.floor(5 + rnd() * 80),
      };
    });
    const label = p.name.split(" ").slice(0, 3).join(" ");
    const createdAt = days(-Math.floor(rnd() * 120) - 5);
    const product = await db.product.create({
      data: {
        storeId: storeIds[p.store], categoryId: catIds[p.cat], brandId: p.brand ? brandIds[p.brand] : null, slug, name: p.name, description: p.desc,
        status: "ACTIVE", basePrice: Math.min(...variantsData.map((v) => v.price)), compareAtPrice: p.compare ? peso(p.compare) : null,
        weightGrams: p.weight ?? 500, warranty: p.warranty, tags: p.tags, publishedAt: createdAt, createdAt, isDemo: true,
        viewCount: Math.floor(rnd() * 3000),
        images: { create: [0, 1, 2, 3].map((i) => ({ url: img(`${slug}-${i}`, i === 0 ? label : "", 800), alt: p.name, sortOrder: i })) },
        options: p.options ? { create: Object.entries(p.options).map(([name, values], i) => ({ name, values, sortOrder: i })) } : undefined,
        specs: p.specs ? { create: p.specs.map(([label, value], i) => ({ label, value, sortOrder: i })) } : undefined,
        variants: { create: variantsData },
      },
      include: { variants: true },
    });
    // 90 days of price history with a couple of changes
    const hist = [peso(p.compare ?? p.price * 1.1), Math.round((base + peso(p.compare ?? p.price)) / 2), base];
    await db.priceHistory.createMany({ data: hist.map((price, i) => ({ productId: product.id, price, recordedAt: days(-90 + i * 40) })) });
    productRecords.push({ id: product.id, storeId: product.storeId, slug, basePrice: product.basePrice, variants: product.variants.map((v) => ({ id: v.id, price: v.price, name: v.name })), name: p.name, image: img(`${slug}-0`, label, 800), categorySlug: p.cat });

    if (["mobile-phones", "shoes", "bags"].includes(p.cat) && STORES.find((s) => s.slug === p.store)?.isOfficial) {
      await db.authenticityRecord.create({
        data: { productId: product.id, status: "VERIFIED", documents: ["/img/ph/auth-cert?w=600&h=800&t=Certificate"], notes: "Authorised distributor certificate verified.", reviewedById: admin.id, reviewedAt: new Date(), codes: { create: Array.from({ length: 5 }, (_, i) => ({ code: `AUTH-${1000 + idx}-${String(i + 1).padStart(4, "0")}` })) } },
      });
    }
  }
  // One product pending review (moderation queue demo)
  await db.product.create({
    data: {
      storeId: storeIds["kalye-streetwear"], categoryId: catIds["mens-apparel"], slug: "kalye-bucket-hat-pending", name: "Kalye Reversible Bucket Hat", description: "Two looks in one hat.",
      status: "PENDING_REVIEW", basePrice: 45000, weightGrams: 200, tags: ["hat"], isDemo: true,
      images: { create: [{ url: img("bucket-hat", "Bucket Hat"), sortOrder: 0 }] },
      variants: { create: [{ sku: "KALY-HAT-1", name: "Default", price: 45000, stock: 30 }] },
    },
  });

  // ── Promotions
  console.log("Seeding promotions, vouchers, banners…");
  const flashProducts = productRecords.filter((_, i) => i % 3 === 0).slice(0, 10);
  await db.promotion.create({
    data: {
      type: "FLASH_SALE", name: "12.12 Flash Sale", discountBps: 2500, startsAt: days(-1), endsAt: days(2), bannerUrl: img("flash", "Flash Sale", 1200),
      items: { create: flashProducts.map((p) => ({ productId: p.id, stockLimit: 50, soldCount: Math.floor(rnd() * 40) })) },
    },
  });
  const pasalubong = productRecords.filter((p) => p.storeId === storeIds["pasalubong-hub"]);
  await db.promotion.create({ data: { storeId: storeIds["pasalubong-hub"], type: "BOGO", name: "Buy 2 Get 1 Pasalubong", buyQty: 2, getQty: 1, startsAt: days(-5), endsAt: days(25), items: { create: pasalubong.map((p) => ({ productId: p.id })) } } });
  const kalyeTee = productRecords.find((p) => p.name.includes("Oversized Heavyweight Tee"))!;
  await db.promotion.create({ data: { storeId: storeIds["kalye-streetwear"], type: "BUNDLE", name: "Any 3 tees for ₱1,399", bundleQty: 3, bundlePrice: 139900, startsAt: days(-5), endsAt: days(25), items: { create: [{ productId: kalyeTee.id }] } } });

  await db.voucher.createMany({
    data: [
      { code: "WELCOME100", scope: "PLATFORM", title: "₱100 off your first order", discountType: "FIXED", value: 10000, minSpend: 50000, perUserLimit: 1, startsAt: days(-30), endsAt: days(60) },
      { code: "FREESHIP", scope: "PLATFORM", title: "Free shipping up to ₱80", discountType: "FREE_SHIPPING", value: 0, maxDiscount: 8000, minSpend: 30000, perUserLimit: 3, startsAt: days(-30), endsAt: days(30) },
      { code: "PALENGKE1212", scope: "PLATFORM", title: "12% off (max ₱500)", discountType: "PERCENT", value: 1200, maxDiscount: 50000, minSpend: 150000, usageLimit: 500, perUserLimit: 1, startsAt: days(-1), endsAt: days(7) },
      { code: "LUMEN500", scope: "STORE", storeId: storeIds["lumen-tech-official"], title: "₱500 off ₱10k+", discountType: "FIXED", value: 50000, minSpend: 1000000, usageLimit: 200, perUserLimit: 1, startsAt: days(-10), endsAt: days(30) },
      { code: "TALA15", scope: "STORE", storeId: storeIds["tala-beauty"], title: "15% off skincare", discountType: "PERCENT", value: 1500, maxDiscount: 30000, minSpend: 80000, perUserLimit: 2, startsAt: days(-10), endsAt: days(30) },
      { code: "KAPE50", scope: "STORE", storeId: storeIds["kape-kultura"], title: "₱50 off", discountType: "FIXED", value: 5000, minSpend: 60000, perUserLimit: 3, startsAt: days(-10), endsAt: days(30) },
    ],
  });
  await db.banner.createMany({
    data: [
      { title: "12.12 Mega Sale", subtitle: "Up to 25% off flash deals + free shipping vouchers", imageUrl: "/img/ph/banner-1212?w=1600&h=600", link: "/flash-deals", sortOrder: 0 },
      { title: "Shop local artisans", subtitle: "Handwoven home goods from Visayas & Mindanao", imageUrl: "/img/ph/banner-artisans?w=1600&h=600", link: "/store/habi-home", sortOrder: 1 },
      { title: "Join a group buy", subtitle: "Team up with friends and unlock lower prices", imageUrl: "/img/ph/banner-group?w=1600&h=600", link: "/group-buys", sortOrder: 2 },
    ],
  });

  // ── Historical orders + reviews
  console.log("Seeding orders & reviews…");
  const reviewTexts = [
    [5, "Sulit! Fast delivery and exactly as described."], [5, "Great quality, will order again."], [4, "Good item, packaging could be better."],
    [5, "Legit seller, very responsive in chat."], [4, "Okay naman, slightly different color from photo."], [3, "Works fine but shipping took a while."],
    [5, "Super worth it for the price!"], [2, "Item arrived with a small scratch, seller offered a partial refund."],
  ] as const;
  let orderSeq = 0;
  for (const p of productRecords) {
    const nOrders = 2 + Math.floor(rnd() * 5);
    for (let k = 0; k < nOrders; k++) {
      const buyer = pick(buyers);
      const v = pick(p.variants);
      const qty = 1 + Math.floor(rnd() * 2);
      const createdAt = days(-Math.floor(rnd() * 85) - 3);
      const subtotal = v.price * qty;
      const shippingFee = 4500 + Math.floor(rnd() * 5) * 1000;
      const total = subtotal + shippingFee;
      const isCompleted = k > 0 || rnd() > 0.3;
      const status = isCompleted ? "COMPLETED" : pick(["TO_PROCESS", "READY_TO_SHIP", "SHIPPED", "DELIVERED"] as const);
      const method = pick(["COD", "GCASH", "MAYA", "CARD"] as const);
      const addr = await db.address.findFirstOrThrow({ where: { userId: buyer.id } });
      const checkout = await db.checkout.create({
        data: {
          userId: buyer.id, idempotencyKey: `seed-${orderSeq}`, paymentMethod: method, subtotal, shippingTotal: shippingFee, discountTotal: 0, grandTotal: total, createdAt,
          shippingAddress: { recipient: addr.recipient, phone: addr.phone, line1: addr.line1, barangay: addr.barangay, city: addr.city, province: addr.province, region: addr.region, postalCode: addr.postalCode },
          payment: { create: { provider: method === "COD" ? "cod" : "sandbox", method, status: method === "COD" && status !== "COMPLETED" ? "PENDING" : "PAID", amount: total, paidAt: createdAt, providerPaymentId: method === "COD" ? null : `sbxpay_seed_${orderSeq}`, createdAt } },
        },
      });
      const completedAt = new Date(createdAt.getTime() + 5 * 86400_000);
      const commission = Math.round(subtotal * 0.05);
      const order = await db.order.create({
        data: {
          number: `PLK-SEED-${String(++orderSeq).padStart(5, "0")}`, checkoutId: checkout.id, buyerId: buyer.id, storeId: p.storeId, status,
          subtotal, shippingFee, total, commission: status === "COMPLETED" ? commission : 0, courierCode: pick(["INHOUSE", "JNT", "LBC"]),
          paidAt: createdAt, createdAt, shippedAt: status !== "TO_PROCESS" ? new Date(createdAt.getTime() + 86400_000) : null,
          deliveredAt: ["DELIVERED", "COMPLETED"].includes(status) ? new Date(createdAt.getTime() + 3 * 86400_000) : null,
          completedAt: status === "COMPLETED" ? completedAt : null,
          items: { create: { productId: p.id, variantId: v.id, productName: p.name, variantName: v.name, imageUrl: p.image, unitPrice: v.price, quantity: qty, lineTotal: subtotal } },
          events: { create: [{ status: "TO_PROCESS", note: "Order placed", createdAt }, ...(status === "COMPLETED" ? [{ status: "COMPLETED" as const, createdAt: completedAt }] : [])] },
        },
        include: { items: true },
      });
      if (status !== "TO_PROCESS") {
        await db.shipment.create({
          data: {
            orderId: order.id, courierCode: order.courierCode, trackingNumber: `SEED${orderSeq}TRK`, weightGrams: 500, fee: shippingFee,
            status: ["DELIVERED", "COMPLETED"].includes(status) ? "DELIVERED" : status === "SHIPPED" ? "IN_TRANSIT" : "AWAITING_PICKUP",
            pickupAddress: {}, dropoffAddress: {}, events: { create: [{ status: "AWAITING_PICKUP", description: "Seller packed the order", createdAt }] },
          },
        });
      }
      if (status === "COMPLETED") {
        await db.ledgerEntry.createMany({
          data: [
            { storeId: p.storeId, orderId: order.id, type: "ORDER_EARNING", amount: subtotal, createdAt: completedAt, note: `Order ${order.number}` },
            { storeId: p.storeId, orderId: order.id, type: "COMMISSION", amount: -commission, createdAt: completedAt, note: "Platform fee 5.0%" },
          ],
        });
        if (rnd() > 0.25) {
          const [rating, body] = pick([...reviewTexts]);
          await db.review.create({
            data: {
              productId: p.id, orderItemId: order.items[0].id, userId: buyer.id, storeId: p.storeId, rating, sellerRating: Math.min(5, rating + 1), deliveryRating: 4 + Math.round(rnd()),
              body, media: rnd() > 0.7 ? [img(`review-${orderSeq}`, "", 400)] : [], helpfulCount: Math.floor(rnd() * 15), createdAt: new Date(completedAt.getTime() + 86400_000),
              sellerReply: rating <= 3 ? "Salamat po sa feedback! We've messaged you to make it right." : null,
            },
          });
          await db.orderItem.update({ where: { id: order.items[0].id }, data: { reviewed: true } });
        }
      }
      await db.product.update({ where: { id: p.id }, data: { soldCount: { increment: qty } } });
    }
  }
  // Recompute product & store ratings
  for (const p of productRecords) {
    const agg = await db.review.aggregate({ where: { productId: p.id, status: "PUBLISHED" }, _avg: { rating: true }, _count: true });
    await db.product.update({ where: { id: p.id }, data: { rating: agg._avg.rating ?? 0, ratingCount: agg._count } });
  }
  for (const id of Object.values(storeIds)) {
    const agg = await db.review.aggregate({ where: { storeId: id, status: "PUBLISHED" }, _avg: { sellerRating: true }, _count: true });
    await db.store.update({ where: { id }, data: { rating: agg._avg.sellerRating ?? 0, ratingCount: agg._count } });
  }

  // ── Social, live, group buys, Q&A, follows
  console.log("Seeding social, live & group buys…");
  for (const b of buyers) for (const s of Object.values(storeIds).slice(0, 3 + Math.floor(rnd() * 4))) await db.storeFollower.create({ data: { userId: b.id, storeId: s } });
  for (const id of Object.values(storeIds)) await db.store.update({ where: { id }, data: { followerCount: await db.storeFollower.count({ where: { storeId: id } }) } });

  const posts = [
    { author: sellers.seller2.id, store: storeIds["kalye-streetwear"], body: "New drop: heavyweight tees in Olive 🌿 Bundle any 3 for ₱1,399 this week only.", product: kalyeTee.id },
    { author: buyers[0].id, store: null, body: "Finally tried the Mt. Apo beans from @Kape Kultura — sobrang bango! Perfect for pour-over.", product: productRecords.find((p) => p.name.startsWith("Mt. Apo"))!.id },
    { author: sellers.seller3.id, store: storeIds["habi-home"], body: "Behind the scenes: our weavers in Catanduanes finishing this month's abaca baskets.", product: productRecords.find((p) => p.name.includes("Abaca"))!.id },
    { author: buyers[3].id, store: null, body: "My WFH setup upgrade — these headphones last the whole week on one charge 🎧", product: productRecords.find((p) => p.name.includes("Studio Over-Ear"))!.id },
  ];
  for (const [i, p] of posts.entries()) {
    const post = await db.post.create({ data: { authorId: p.author, storeId: p.store, body: p.body, media: [img(`post-${i}`, "", 800)], createdAt: days(-i), products: { create: { productId: p.product } } } });
    for (const b of buyers.slice(0, 2 + i)) await db.postLike.create({ data: { postId: post.id, userId: b.id } });
    await db.postComment.create({ data: { postId: post.id, userId: buyers[(i + 1) % buyers.length].id, body: "Ganda! Adding to cart 🛒" } });
    await db.post.update({ where: { id: post.id }, data: { likeCount: 2 + i, commentCount: 1 } });
  }
  await db.collection.create({ data: { userId: buyers[0].id, title: "Coffee nook essentials", description: "Everything for a cozy home café", items: { create: productRecords.filter((p) => ["coffee", "kitchen"].includes(p.categorySlug)).slice(0, 5).map((p) => ({ productId: p.id })) } } });

  const audioStore = storeIds["mabuhay-audio"];
  const audioProducts = productRecords.filter((p) => p.storeId === audioStore);
  const live = await db.livestream.create({
    data: {
      storeId: audioStore, title: "Earbuds face-off: ANC test on a jeepney 🚍", description: "We test noise cancelling in real Manila traffic. Live-only voucher inside!",
      status: "LIVE", scheduledAt: days(-0.05), startedAt: days(-0.04), coverUrl: img("live-audio", "LIVE", 800), pinnedProductId: audioProducts[0].id, viewerCount: 0, peakViewers: 120,
      streamUrl: null, streamKey: "demo-stream-key-audio",
      products: { create: audioProducts.map((p, i) => ({ productId: p.id, sortOrder: i, livePrice: Math.round(p.basePrice * 0.85) })) },
    },
  });
  await db.voucher.create({ data: { code: "LIVEBUDS", scope: "LIVE", storeId: audioStore, livestreamId: live.id, title: "Live-only ₱200 off", discountType: "FIXED", value: 20000, minSpend: 150000, usageLimit: 100, perUserLimit: 1, isPublic: false, startsAt: days(-1), endsAt: days(1) } });
  for (const [i, c] of ["Hello from Cebu!", "How's the battery life?", "Pa-pin po ng Buds Pro 🙏", "Mine!"].entries()) await db.liveComment.create({ data: { livestreamId: live.id, userId: buyers[i % buyers.length].id, body: c } });
  await db.livestream.create({ data: { storeId: storeIds["tala-beauty"], title: "Skincare for humid weather — live Q&A", status: "SCHEDULED", scheduledAt: days(1.5), coverUrl: img("live-tala", "Tala LIVE", 800), products: { create: productRecords.filter((p) => p.storeId === storeIds["tala-beauty"]).map((p, i) => ({ productId: p.id, sortOrder: i })) } } });

  const gbProduct = productRecords.find((p) => p.name.includes("Buds Pro"))!;
  const gb = await db.groupBuy.create({ data: { storeId: gbProduct.storeId, productId: gbProduct.id, hostId: buyers[0].id, title: "Buds Pro group buy — 5 buyers unlock ₱1,899", groupPrice: 189900, minParticipants: 5, maxParticipants: 20, deadline: days(3) } });
  for (const b of buyers.slice(0, 3)) await db.groupBuyParticipant.create({ data: { groupBuyId: gb.id, userId: b.id, variantId: gbProduct.variants[0].id, quantity: 1 } });
  const gbCoffee = productRecords.find((p) => p.name.startsWith("Mt. Apo"))!;
  await db.groupBuy.create({ data: { storeId: gbCoffee.storeId, productId: gbCoffee.id, title: "Coffee club: 10 bags at ₱360 each", groupPrice: 36000, minParticipants: 10, deadline: days(5) } });

  const qaProduct = productRecords[0];
  await db.productQuestion.create({ data: { productId: qaProduct.id, askerId: buyers[2].id, question: "Does it support dual SIM + microSD at the same time?", answer: "Yes po — hybrid tray with 2 nano SIM slots plus a dedicated microSD slot.", answererId: sellers.seller1.id, answeredAt: days(-2) } });
  await db.productQuestion.create({ data: { productId: qaProduct.id, askerId: buyers[3].id, question: "Is there a charger included in the box?", answer: "Yes, 67W charger and cable are included.", answererId: sellers.seller1.id, answeredAt: days(-1) } });

  // Wishlist / price watches / recently viewed for buyer1
  const wl = await db.wishlist.findFirstOrThrow({ where: { userId: buyers[0].id } });
  for (const p of productRecords.slice(0, 4)) await db.wishlistItem.create({ data: { wishlistId: wl.id, productId: p.id } });
  await db.priceWatch.create({ data: { userId: buyers[0].id, productId: productRecords[2].id, lastPrice: productRecords[2].basePrice, targetPrice: productRecords[2].basePrice - 200000 } });
  for (const [i, p] of productRecords.slice(5, 12).entries()) await db.recentlyViewed.create({ data: { userId: buyers[0].id, productId: p.id, viewedAt: days(-i * 0.1) } });

  // A conversation
  const conv = await db.conversation.create({
    data: { storeId: storeIds["lumen-tech-official"], buyerId: buyers[0].id, members: { create: [{ userId: buyers[0].id, lastReadAt: new Date() }, { userId: sellers.seller1.id }] } },
  });
  await db.message.createMany({
    data: [
      { conversationId: conv.id, senderId: buyers[0].id, body: "Hi! Is the Lumen X5 Seafoam available for same-day delivery in QC?", productId: productRecords[0].id, createdAt: days(-0.2) },
      { conversationId: conv.id, senderId: sellers.seller1.id, body: "Hello po! Yes, in stock. Choose Same-day rider delivery at checkout if you're in Makati; for QC it's next-day.", createdAt: days(-0.19) },
    ],
  });
  await db.conversation.update({ where: { id: conv.id }, data: { lastMessageAt: days(-0.19) } });

  await db.notification.createMany({
    data: [
      { userId: buyers[0].id, type: "PRICE_DROP", title: "Price drop alert", body: `${productRecords[2].name} dropped in price.`, link: `/product/${productRecords[2].slug}` },
      { userId: buyers[0].id, type: "PROMOTION", title: "12.12 is live!", body: "Flash deals up to 25% off — ends in 2 days.", link: "/flash-deals" },
    ],
  });

  // Payout request & a fraud report
  await db.payout.create({ data: { storeId: storeIds["kalye-streetwear"], amount: 300000, method: "GCASH", accountName: "Bea Reyes", accountNumber: "09170001234" } });
  await db.report.create({ data: { reporterId: buyers[4].id, targetType: "PRODUCT", targetId: productRecords[13].id, reason: "Suspected counterfeit", details: "Logo looks different from official photos.", isFraud: true } });

  console.log(`\n✔ Seed complete.\n  Login with any demo account, password: ${DEMO_PASSWORD}\n  admin@palengke.test · seller1@palengke.test · buyer1@palengke.test · rider1@palengke.test`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());

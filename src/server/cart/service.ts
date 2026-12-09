import "server-only";
import { db } from "@/server/db";
import { AppError } from "@/server/errors";
import { getActiveFlash } from "@/server/catalog/service";
import { flashPrice } from "@/server/promotions/pricing";

export const MAX_QTY_PER_LINE = 99;

export type CartLine = {
  id: string;
  variantId: string;
  productId: string;
  productSlug: string;
  productName: string;
  variantName: string;
  image: string | null;
  unitPrice: number;
  originalPrice: number;
  quantity: number;
  stock: number;
  selected: boolean;
  weightGrams: number;
  available: boolean; // product active & store active
  issue: string | null;
};

export type CartStoreGroup = {
  store: { id: string; name: string; slug: string; city: string | null; province: string | null; isOpen: boolean };
  lines: CartLine[];
  subtotal: number; // selected & available lines only
};

async function ensureCart(userId: string) {
  return db.cart.upsert({ where: { userId }, create: { userId }, update: {}, select: { id: true } });
}

export async function getCart(userId: string): Promise<{ groups: CartStoreGroup[]; count: number; selectedSubtotal: number; selectedCount: number }> {
  const cart = await db.cart.findUnique({
    where: { userId },
    include: {
      items: {
        orderBy: { addedAt: "desc" },
        include: {
          variant: {
            include: {
              product: {
                select: {
                  id: true, slug: true, name: true, status: true, weightGrams: true,
                  images: { take: 1, orderBy: { sortOrder: "asc" }, select: { url: true } },
                  store: { select: { id: true, name: true, slug: true, city: true, province: true, status: true, isOpen: true } },
                },
              },
            },
          },
        },
      },
    },
  });
  if (!cart) return { groups: [], count: 0, selectedSubtotal: 0, selectedCount: 0 };

  const flash = await getActiveFlash([...new Set(cart.items.map((i) => i.variant.productId))]);
  const groups = new Map<string, CartStoreGroup>();
  for (const item of cart.items) {
    const v = item.variant;
    const p = v.product;
    const f = flash.get(p.id);
    const unitPrice = f ? flashPrice(v.price, f.discountBps) : v.price;
    const available = p.status === "ACTIVE" && p.store.status === "ACTIVE" && v.isActive;
    const issue = !available
      ? "No longer available"
      : !p.store.isOpen
        ? "Store is on vacation"
        : v.stock <= 0
          ? "Out of stock"
          : item.quantity > v.stock
            ? `Only ${v.stock} left`
            : null;
    const line: CartLine = {
      id: item.id,
      variantId: v.id,
      productId: p.id,
      productSlug: p.slug,
      productName: p.name,
      variantName: v.name,
      image: v.imageUrl ?? p.images[0]?.url ?? null,
      unitPrice,
      originalPrice: v.compareAtPrice ?? v.price,
      quantity: item.quantity,
      stock: v.stock,
      selected: item.selected,
      weightGrams: p.weightGrams,
      available: available && p.store.isOpen,
      issue,
    };
    const g = groups.get(p.store.id) ?? {
      store: { id: p.store.id, name: p.store.name, slug: p.store.slug, city: p.store.city, province: p.store.province, isOpen: p.store.isOpen },
      lines: [],
      subtotal: 0,
    };
    g.lines.push(line);
    if (line.selected && !line.issue) g.subtotal += line.unitPrice * line.quantity;
    groups.set(p.store.id, g);
  }
  const all = [...groups.values()];
  const selectedLines = all.flatMap((g) => g.lines.filter((l) => l.selected && !l.issue));
  return {
    groups: all,
    count: cart.items.reduce((a, i) => a + i.quantity, 0),
    selectedSubtotal: all.reduce((a, g) => a + g.subtotal, 0),
    selectedCount: selectedLines.reduce((a, l) => a + l.quantity, 0),
  };
}

export async function cartCount(userId: string) {
  const r = await db.cartItem.aggregate({ where: { cart: { userId } }, _sum: { quantity: true } });
  return r._sum.quantity ?? 0;
}

export async function addToCart(userId: string, variantId: string, quantity: number) {
  if (quantity < 1 || quantity > MAX_QTY_PER_LINE) throw new AppError("Invalid quantity.", "VALIDATION");
  const variant = await db.productVariant.findUnique({
    where: { id: variantId },
    include: { product: { select: { status: true, store: { select: { status: true, ownerId: true } } } } },
  });
  if (!variant || !variant.isActive || variant.product.status !== "ACTIVE" || variant.product.store.status !== "ACTIVE")
    throw new AppError("This item is not available.", "NOT_FOUND");
  if (variant.product.store.ownerId === userId) throw new AppError("You can't buy from your own store.", "FORBIDDEN");

  const cart = await ensureCart(userId);
  const existing = await db.cartItem.findUnique({ where: { cartId_variantId: { cartId: cart.id, variantId } } });
  const newQty = Math.min(MAX_QTY_PER_LINE, (existing?.quantity ?? 0) + quantity);
  if (newQty > variant.stock) throw new AppError(variant.stock > 0 ? `Only ${variant.stock} left in stock.` : "Out of stock.", "OUT_OF_STOCK");

  await db.cartItem.upsert({
    where: { cartId_variantId: { cartId: cart.id, variantId } },
    create: { cartId: cart.id, variantId, quantity: newQty },
    update: { quantity: newQty, selected: true },
  });
  await db.cart.update({ where: { id: cart.id }, data: { abandonedNotifiedAt: null } });
}

export async function updateCartItem(userId: string, itemId: string, data: { quantity?: number; selected?: boolean }) {
  const item = await db.cartItem.findFirst({ where: { id: itemId, cart: { userId } }, include: { variant: { select: { stock: true } } } });
  if (!item) throw new AppError("Item not found.", "NOT_FOUND");
  if (data.quantity != null) {
    if (data.quantity < 1 || data.quantity > MAX_QTY_PER_LINE) throw new AppError("Invalid quantity.", "VALIDATION");
    if (data.quantity > item.variant.stock) throw new AppError(`Only ${item.variant.stock} left in stock.`, "OUT_OF_STOCK");
  }
  await db.cartItem.update({ where: { id: itemId }, data });
}

export async function setAllSelected(userId: string, selected: boolean, storeId?: string) {
  await db.cartItem.updateMany({
    where: { cart: { userId }, ...(storeId ? { variant: { product: { storeId } } } : {}) },
    data: { selected },
  });
}

export async function removeCartItems(userId: string, itemIds: string[]) {
  await db.cartItem.deleteMany({ where: { id: { in: itemIds }, cart: { userId } } });
}

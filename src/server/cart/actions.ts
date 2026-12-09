"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { action, parse } from "@/server/errors";
import { requireUser } from "@/server/auth/guards";
import { rateLimit } from "@/server/rate-limit";
import * as cart from "./service";

export async function addToCartAction(input: { variantId: string; quantity: number }) {
  return action(async () => {
    const me = await requireUser();
    await rateLimit("cart", me.id, 60, 60);
    const v = parse(z.object({ variantId: z.string().min(1), quantity: z.number().int().min(1).max(99) }), input);
    await cart.addToCart(me.id, v.variantId, v.quantity);
    revalidatePath("/cart");
    return { count: await cart.cartCount(me.id) };
  }, "Added to cart");
}

export async function updateCartItemAction(input: { itemId: string; quantity?: number; selected?: boolean }) {
  return action(async () => {
    const me = await requireUser();
    const v = parse(
      z.object({ itemId: z.string(), quantity: z.number().int().min(1).max(99).optional(), selected: z.boolean().optional() }),
      input,
    );
    await cart.updateCartItem(me.id, v.itemId, { quantity: v.quantity, selected: v.selected });
    revalidatePath("/cart");
  });
}

export async function selectAllAction(input: { selected: boolean; storeId?: string }) {
  return action(async () => {
    const me = await requireUser();
    await cart.setAllSelected(me.id, input.selected, input.storeId);
    revalidatePath("/cart");
  });
}

export async function removeCartItemsAction(itemIds: string[]) {
  return action(async () => {
    const me = await requireUser();
    await cart.removeCartItems(me.id, z.array(z.string()).max(200).parse(itemIds));
    revalidatePath("/cart");
  });
}

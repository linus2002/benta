import "server-only";
import { redirect } from "next/navigation";
import { getStoreContext, requireUserPage, storeCan, type StoreContext } from "@/server/auth/guards";
import type { StorePermission } from "@/config/site";

/** Page guard for /seller/*: signed in, has a store, and (optionally) the staff permission. */
export async function sellerPage(perm?: StorePermission, next = "/seller"): Promise<StoreContext> {
  await requireUserPage(next);
  const ctx = await getStoreContext();
  if (!ctx) redirect("/account/sell");
  if (perm && !storeCan(ctx, perm)) redirect(`/seller?denied=${perm}`);
  return ctx;
}

export const permsOf = (ctx: StoreContext) => (ctx.isOwner ? ["*"] : (ctx.permissions as string[]));

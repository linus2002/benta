"use client";

import Link from "next/link";
import { MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useRun } from "@/components/common/client";
import { deleteProductAction, setProductStatusAction } from "@/server/actions/seller";

export function ProductRowActions({ id, slug, status }: { id: string; slug: string; status: string }) {
  const { run, pending } = useRun();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Product actions" disabled={pending} />}><MoreHorizontal /></DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem render={<Link href={`/seller/products/${id}`} />}>Edit</DropdownMenuItem>
        {status === "ACTIVE" && <DropdownMenuItem render={<Link href={`/product/${slug}`} target="_blank" />}>View in store</DropdownMenuItem>}
        {["DRAFT", "REJECTED", "ARCHIVED"].includes(status) && <DropdownMenuItem onClick={() => run(() => setProductStatusAction(id, "PUBLISH"))}>Publish</DropdownMenuItem>}
        {status === "ACTIVE" && <DropdownMenuItem onClick={() => run(() => setProductStatusAction(id, "DRAFT"))}>Unlist (move to drafts)</DropdownMenuItem>}
        {status !== "ARCHIVED" && <DropdownMenuItem onClick={() => run(() => setProductStatusAction(id, "ARCHIVED"))}>Archive</DropdownMenuItem>}
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={() => {
          if (!confirm("Delete this product? Products with past orders are archived instead.")) return;
          run(() => deleteProductAction(id), { onSuccess: (r) => toast.success(r === "archived" ? "Product has orders, so it was archived" : "Product deleted") });
        }}>Delete</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

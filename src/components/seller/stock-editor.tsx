"use client";

import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useRun } from "@/components/common/client";
import { adjustStockAction } from "@/server/actions/seller";
import { cn } from "@/lib/utils";

export function StockEditor({ variantId, stock, low }: { variantId: string; stock: number; low: boolean }) {
  const [value, setValue] = useState(String(stock));
  const { run, pending } = useRun();
  const n = parseInt(value, 10);
  const dirty = Number.isInteger(n) && n !== stock;
  const add = (d: number) => run(() => adjustStockAction(variantId, "add", d), { onSuccess: (r) => setValue(String(r.stock)) });
  return (
    <div className="flex items-center gap-1">
      <Button size="icon-sm" variant="outline" aria-label="Decrease by 1" disabled={pending || stock <= 0} onClick={() => add(-1)}><Minus /></Button>
      <Input className={cn("h-8 w-20 text-center", stock === 0 && "border-sale text-sale", low && "border-amber-400")} value={value} onChange={(e) => setValue(e.target.value)} inputMode="numeric" aria-label="Stock" />
      <Button size="icon-sm" variant="outline" aria-label="Increase by 1" disabled={pending} onClick={() => add(1)}><Plus /></Button>
      {dirty && <Button size="sm" disabled={pending || n < 0} onClick={() => run(() => adjustStockAction(variantId, "set", n))}>Save</Button>}
    </div>
  );
}

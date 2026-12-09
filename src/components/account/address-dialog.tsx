"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { AddressForm, type AddressValues } from "./address-form";

export function AddressDialog({ initial }: { initial?: AddressValues }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={initial ? <Button variant="ghost" size="sm" /> : <Button />}>
        {initial ? "Edit" : <><Plus /> Add address</>}
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader><DialogTitle>{initial ? "Edit address" : "New address"}</DialogTitle></DialogHeader>
        <AddressForm initial={initial} onSaved={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Bookmark, Check, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ActionForm, Field, SubmitButton, fieldErrors } from "@/components/common/form";
import { useRun } from "@/components/common/client";
import { createCollectionAction, toggleCollectionItemAction } from "@/server/actions/buyer";

export function NewCollectionDialog({ onCreated }: { onCreated?: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button />}><Plus /> New collection</DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>New collection</DialogTitle></DialogHeader>
        <ActionForm action={createCollectionAction} onSuccess={(d) => { setOpen(false); onCreated?.(d.id); }} className="space-y-3">
          {(s) => (
            <>
              <Field label="Title" name="title" errors={fieldErrors(s)}><Input name="title" maxLength={80} placeholder="e.g. Dorm essentials" required /></Field>
              <Field label="Description" name="description" errors={fieldErrors(s)}><Input name="description" maxLength={300} /></Field>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isPublic" value="true" className="accent-primary" /> Public — anyone with the link can view</label>
              <SubmitButton className="w-full">Create</SubmitButton>
            </>
          )}
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}

/** "Add to collection" popover on the product page. */
export function AddToCollection({ productId, collections, loggedIn, next }: { productId: string; collections: { id: string; title: string; has: boolean }[]; loggedIn: boolean; next: string }) {
  const router = useRouter();
  const { run, pending } = useRun();
  const [state, setState] = useState(collections);
  if (!loggedIn) return <Button variant="ghost" size="sm" onClick={() => router.push(`/login?next=${encodeURIComponent(next)}`)}><Bookmark /> Collect</Button>;
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="ghost" size="sm" />}><Bookmark /> Collect</PopoverTrigger>
      <PopoverContent className="w-64 p-2">
        {state.length === 0 ? (
          <p className="p-2 text-sm text-muted-foreground">No collections yet. Create one in <a href="/account/collections" className="text-primary underline">your account</a>.</p>
        ) : (
          <ul>
            {state.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  disabled={pending}
                  className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-sm hover:bg-muted"
                  onClick={() => run(() => toggleCollectionItemAction(c.id, productId), { refresh: false, onSuccess: (on) => setState((s) => s.map((x) => (x.id === c.id ? { ...x, has: on } : x))) })}
                >
                  <span className="truncate">{c.title}</span>
                  {c.has && <Check className="size-4 text-primary" />}
                </button>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}

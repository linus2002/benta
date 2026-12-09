"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { ActionForm, Field, SubmitButton, fieldErrors } from "@/components/common/form";
import { MediaUploader } from "@/components/common/uploader";
import { NativeSelect } from "@/components/common/primitives";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { createPostAction } from "@/server/actions/buyer";

type Tag = { id: string; name: string };

export function PostComposer({ stores }: { stores: { id: string; name: string }[] }) {
  const [key, setKey] = useState(0); // remount to clear uploader + tags after posting
  return <ComposerInner key={key} stores={stores} onDone={() => setKey((k) => k + 1)} />;
}

function ComposerInner({ stores, onDone }: { stores: { id: string; name: string }[]; onDone: () => void }) {
  const [tags, setTags] = useState<Tag[]>([]);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Tag[]>([]);

  useEffect(() => {
    if (q.trim().length < 2) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/search/suggest?q=${encodeURIComponent(q)}`, { signal: ctrl.signal })
        .then((r) => r.json())
        .then((d: { products: Tag[] }) => setResults(d.products))
        .catch(() => {});
    }, 250);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [q]);

  return (
    <ActionForm action={createPostAction} className="space-y-3 rounded-xl border bg-card p-4" onSuccess={onDone}>
      {(s) => (
        <>
          <Field name="body" errors={fieldErrors(s)}>
            <Textarea id="body" name="body" rows={3} maxLength={2000} placeholder="Share a haul, a review or a tip…" aria-label="Post text" />
          </Field>
          <MediaUploader name="media" folder="posts" max={6} />
          <div className="space-y-2">
            {tags.map((t) => <input key={t.id} type="hidden" name="productIds[]" value={t.id} />)}
            {tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {tags.map((t) => (
                  <span key={t.id} className="flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs">
                    {t.name}
                    <button type="button" onClick={() => setTags((x) => x.filter((y) => y.id !== t.id))} aria-label={`Remove ${t.name}`}><X className="size-3" /></button>
                  </span>
                ))}
              </div>
            )}
            {tags.length < 6 && (
              <div className="relative">
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tag products (search)…" aria-label="Tag products" />
                {q.trim().length >= 2 && results.length > 0 && (
                  <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-lg border bg-popover text-sm shadow">
                    {results.filter((r) => !tags.some((t) => t.id === r.id)).map((r) => (
                      <li key={r.id}>
                        <button type="button" className="w-full px-3 py-2 text-left hover:bg-muted" onClick={() => { setTags((x) => [...x, r]); setQ(""); setResults([]); }}>{r.name}</button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
          <div className="flex items-center justify-between gap-3">
            {stores.length > 0 ? (
              <NativeSelect name="asStoreId" defaultValue="" className="w-auto" aria-label="Post as">
                <option value="">Post as myself</option>
                {stores.map((st) => <option key={st.id} value={st.id}>Post as {st.name}</option>)}
              </NativeSelect>
            ) : <span />}
            <SubmitButton pendingText="Posting…">Post</SubmitButton>
          </div>
        </>
      )}
    </ActionForm>
  );
}

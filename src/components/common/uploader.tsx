"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { ImagePlus, Loader2, X, ArrowLeft, ArrowRight } from "lucide-react";
import { uploadFile } from "./client";
import { cn } from "@/lib/utils";

/**
 * Multi-file uploader. Uploaded URLs are submitted with the surrounding form
 * as hidden inputs named `${name}[]` (order preserved).
 */
export function MediaUploader({
  name, folder, initial = [], max = 8, accept = "image", className, onChange, label = "Add photo",
}: {
  name: string; folder: string; initial?: string[]; max?: number; accept?: "image" | "media" | "document"; className?: string; onChange?: (urls: string[]) => void; label?: string;
}) {
  const [urls, setUrls] = useState<string[]>(initial);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const update = (next: string[]) => {
    setUrls(next);
    onChange?.(next);
  };

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    const added: string[] = [];
    for (const f of Array.from(files).slice(0, max - urls.length)) {
      try {
        added.push(await uploadFile(f, folder, accept));
      } catch (e) {
        toast.error(`${f.name}: ${(e as Error).message}`);
      }
    }
    update([...urls, ...added]);
    setBusy(false);
    if (input.current) input.current.value = "";
  }

  const move = (i: number, d: -1 | 1) => {
    const n = [...urls];
    const j = i + d;
    if (j < 0 || j >= n.length) return;
    [n[i], n[j]] = [n[j], n[i]];
    update(n);
  };

  const isVideo = (u: string) => /\.(mp4|webm)$/i.test(u);
  const isDoc = (u: string) => /\.pdf$/i.test(u);

  return (
    <div className={cn("flex flex-wrap gap-3", className)}>
      {urls.map((u, i) => (
        <div key={u} className="group relative size-24 overflow-hidden rounded-lg border bg-muted">
          {isVideo(u) ? <video src={u} className="size-full object-cover" muted /> : isDoc(u) ? <a href={u} target="_blank" className="flex size-full items-center justify-center text-xs underline">PDF</a> : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={u} alt="" className="size-full object-cover" />
          )}
          {i === 0 && accept !== "document" && <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1 text-[10px] text-white">Cover</span>}
          <div className="absolute inset-x-0 top-0 flex justify-between p-1 opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100">
            <div className="flex gap-0.5">
              <button type="button" aria-label="Move left" onClick={() => move(i, -1)} className="rounded bg-white/90 p-0.5"><ArrowLeft className="size-3" /></button>
              <button type="button" aria-label="Move right" onClick={() => move(i, 1)} className="rounded bg-white/90 p-0.5"><ArrowRight className="size-3" /></button>
            </div>
            <button type="button" aria-label="Remove" onClick={() => update(urls.filter((x) => x !== u))} className="rounded bg-white/90 p-0.5"><X className="size-3" /></button>
          </div>
          <input type="hidden" name={`${name}[]`} value={u} />
        </div>
      ))}
      {urls.length < max && (
        <button type="button" onClick={() => input.current?.click()} disabled={busy} className="flex size-24 flex-col items-center justify-center gap-1 rounded-lg border border-dashed text-xs text-muted-foreground hover:bg-muted disabled:opacity-60">
          {busy ? <Loader2 className="size-5 animate-spin" /> : <ImagePlus className="size-5" />}
          {busy ? "Uploading…" : label}
        </button>
      )}
      <input
        ref={input}
        type="file"
        hidden
        multiple={max > 1}
        accept={accept === "image" ? "image/jpeg,image/png,image/webp,image/gif" : accept === "media" ? "image/*,video/mp4,video/webm" : "application/pdf,image/*"}
        onChange={(e) => onFiles(e.target.files)}
      />
    </div>
  );
}

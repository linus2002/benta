"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { Img } from "@/components/common/primitives";

/** Image gallery with thumbnail strip and hover zoom (zoom origin follows the cursor). */
export function Gallery({ images, name, videoUrl }: { images: { url: string; alt?: string | null }[]; name: string; videoUrl?: string | null }) {
  const [active, setActive] = useState(0);
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null);
  const [showVideo, setShowVideo] = useState(false);
  const list = images.length ? images : [{ url: "/img/ph/none?w=800", alt: name }];
  const current = list[Math.min(active, list.length - 1)];

  return (
    <div className="space-y-3">
      <div
        className="relative aspect-square cursor-zoom-in overflow-hidden rounded-xl border bg-muted"
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setZoom({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
        }}
        onMouseLeave={() => setZoom(null)}
      >
        {showVideo && videoUrl ? (
          <video src={videoUrl} controls autoPlay className="size-full bg-black object-contain" />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={current.url}
            alt={current.alt ?? name}
            className="size-full object-cover transition-transform duration-150"
            style={zoom ? { transform: "scale(2)", transformOrigin: `${zoom.x}% ${zoom.y}%` } : undefined}
          />
        )}
      </div>
      <div className="scrollbar-none flex gap-2 overflow-x-auto">
        {videoUrl && (
          <button type="button" onClick={() => setShowVideo(true)} className={cn("flex size-16 shrink-0 items-center justify-center rounded-lg border bg-black text-xs text-white", showVideo && "ring-2 ring-primary")}>
            ▶ Video
          </button>
        )}
        {list.map((img, i) => (
          <button
            key={img.url + i}
            type="button"
            onClick={() => { setActive(i); setShowVideo(false); }}
            onMouseEnter={() => { setActive(i); setShowVideo(false); }}
            className={cn("size-16 shrink-0 overflow-hidden rounded-lg border", i === active && !showVideo && "ring-2 ring-primary")}
            aria-label={`Show image ${i + 1}`}
          >
            <Img src={img.url} alt="" className="size-full" />
          </button>
        ))}
      </div>
    </div>
  );
}

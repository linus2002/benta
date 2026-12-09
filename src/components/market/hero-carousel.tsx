"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

type Banner = { id: string; title: string; subtitle: string | null; imageUrl: string; link: string };

export function HeroCarousel({ banners }: { banners: Banner[] }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused || banners.length < 2) return;
    const t = setInterval(() => setI((x) => (x + 1) % banners.length), 6000);
    return () => clearInterval(t);
  }, [paused, banners.length]);
  if (!banners.length) return null;
  const go = (d: number) => setI((x) => (x + d + banners.length) % banners.length);

  return (
    <section className="relative overflow-hidden rounded-2xl border" aria-roledescription="carousel" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <div className="flex transition-transform duration-500 ease-out" style={{ transform: `translateX(-${i * 100}%)` }}>
        {banners.map((b, idx) => (
          <Link key={b.id} href={b.link} className="relative block aspect-[16/7] w-full shrink-0 sm:aspect-[16/5]" aria-hidden={idx !== i} tabIndex={idx === i ? 0 : -1}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={b.imageUrl} alt="" className="absolute inset-0 size-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-r from-black/55 via-black/20 to-transparent" />
            <div className="absolute inset-y-0 left-0 flex max-w-lg flex-col justify-center gap-2 p-6 text-white sm:p-10">
              <h2 className="text-2xl font-semibold tracking-tight sm:text-4xl">{b.title}</h2>
              {b.subtitle && <p className="text-sm text-white/85 sm:text-base">{b.subtitle}</p>}
              <span className="mt-2 inline-flex w-fit rounded-full bg-white px-4 py-2 text-sm font-medium text-foreground">Shop now</span>
            </div>
          </Link>
        ))}
      </div>
      {banners.length > 1 && (
        <>
          <button onClick={() => go(-1)} aria-label="Previous slide" className="absolute top-1/2 left-3 hidden -translate-y-1/2 rounded-full bg-white/80 p-1.5 shadow sm:block"><ChevronLeft className="size-4" /></button>
          <button onClick={() => go(1)} aria-label="Next slide" className="absolute top-1/2 right-3 hidden -translate-y-1/2 rounded-full bg-white/80 p-1.5 shadow sm:block"><ChevronRight className="size-4" /></button>
          <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1.5">
            {banners.map((b, idx) => (
              <button key={b.id} onClick={() => setI(idx)} aria-label={`Slide ${idx + 1}`} className={cn("h-1.5 rounded-full bg-white/60 transition-all", idx === i ? "w-6 bg-white" : "w-1.5")} />
            ))}
          </div>
        </>
      )}
    </section>
  );
}

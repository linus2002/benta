"use client";

import { useEffect, useRef, useState } from "react";
import { VideoOff } from "lucide-react";

/** HLS player: native HLS on Safari/iOS, hls.js elsewhere (lazy-loaded). */
export function LivePlayer({ src, poster, live }: { src: string | null; poster?: string | null; live: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const video = ref.current;
    if (!video || !src || !live) return;
    let destroy: (() => void) | undefined;
    if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = src;
    } else {
      void import("hls.js").then(({ default: Hls }) => {
        if (!Hls.isSupported()) return setError("Your browser can't play this stream.");
        const hls = new Hls({ lowLatencyMode: true });
        hls.loadSource(src);
        hls.attachMedia(video);
        hls.on(Hls.Events.ERROR, (_e, d) => { if (d.fatal) setError("The stream is temporarily unavailable."); });
        destroy = () => hls.destroy();
      });
    }
    return () => destroy?.();
  }, [src, live]);

  if (!src || !live || error)
    return (
      <div className="relative flex aspect-video items-center justify-center overflow-hidden rounded-xl bg-black text-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {poster && <img src={poster} alt="" className="absolute inset-0 size-full object-cover opacity-40" />}
        <div className="relative flex flex-col items-center gap-2 p-6 text-center text-sm">
          <VideoOff className="size-8" />
          {error ?? (live ? "Video feed not connected — the seller is live in chat. Configure a streaming provider (HLS URL) to show video." : "The stream hasn't started yet.")}
        </div>
      </div>
    );
  return <video ref={ref} poster={poster ?? undefined} controls autoPlay muted playsInline className="aspect-video w-full rounded-xl bg-black" />;
}

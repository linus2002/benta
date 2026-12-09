import { ImageResponse } from "next/og";

/** App icons for the web manifest: /icons/192, /icons/512 (add ?maskable=1 for a safe-zone version). */
export async function GET(req: Request, ctx: RouteContext<"/icons/[size]">) {
  const size = Number((await ctx.params).size);
  if (![192, 512].includes(size)) return new Response("Not found", { status: 404 });
  const maskable = new URL(req.url).searchParams.has("maskable");
  const glyph = Math.round(size * (maskable ? 0.42 : 0.6));
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#0f766e", borderRadius: maskable ? 0 : size * 0.22 }}>
        <div style={{ color: "white", fontSize: glyph, fontWeight: 700, lineHeight: 1 }}>P</div>
      </div>
    ),
    { width: size, height: size, headers: { "Cache-Control": "public, max-age=604800, immutable" } },
  );
}

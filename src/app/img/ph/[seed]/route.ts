/**
 * Deterministic SVG placeholder images for DEMO data only (no external image hosts).
 * /img/ph/<seed>?t=Label&w=600&h=600
 * Real listings use uploaded images served from storage.
 */
const PALETTE = [
  ["#F4F1EC", "#B9A88F"], ["#EEF2F6", "#8BA0B8"], ["#F3EEF4", "#A38BB0"], ["#EEF4F0", "#86A895"],
  ["#F6F0EA", "#C29A73"], ["#EDF1F4", "#6F8796"], ["#F5EFEF", "#B88A8A"], ["#F1F3EA", "#9AA36F"],
];

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export async function GET(req: Request, ctx: RouteContext<"/img/ph/[seed]">) {
  const { seed } = await ctx.params;
  const url = new URL(req.url);
  const w = Math.min(1600, Math.max(40, Number(url.searchParams.get("w")) || 600));
  const h = Math.min(1600, Math.max(40, Number(url.searchParams.get("h")) || w));
  const label = (url.searchParams.get("t") ?? "").slice(0, 40);
  const hv = hash(seed);
  const [bg, fg] = PALETTE[hv % PALETTE.length];
  const shape = hv % 3;
  const cx = w / 2, cy = h / 2 - (label ? h * 0.06 : 0), r = Math.min(w, h) * 0.22;
  const art =
    shape === 0 ? `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fg}" opacity=".85"/>`
    : shape === 1 ? `<rect x="${cx - r}" y="${cy - r}" width="${r * 2}" height="${r * 2}" rx="${r * 0.25}" fill="${fg}" opacity=".85"/>`
    : `<path d="M${cx} ${cy - r} L${cx + r} ${cy + r * 0.8} L${cx - r} ${cy + r * 0.8} Z" fill="${fg}" opacity=".85"/>`;
  const fontSize = Math.max(12, Math.round(Math.min(w, h) * 0.055));
  const text = label
    ? `<text x="50%" y="${cy + r + fontSize * 2}" text-anchor="middle" font-family="Poppins, Arial, sans-serif" font-size="${fontSize}" font-weight="500" fill="#3f3f46">${esc(label)}</text>`
    : "";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="100%" height="100%" fill="${bg}"/>${art}${text}</svg>`;
  return new Response(svg, {
    headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=31536000, immutable", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'" },
  });
}

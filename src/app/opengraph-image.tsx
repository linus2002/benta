import { ImageResponse } from "next/og";
import { site } from "@/config/site";

// Default share image (Facebook, Messenger, Viber, X) for pages without their own photo.
export const alt = `${site.name} — ${site.tagline}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", padding: 80, background: "linear-gradient(135deg, #0f766e 0%, #134e4a 100%)", color: "white" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          <div style={{ width: 96, height: 96, borderRadius: 24, background: "white", color: "#0f766e", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 64, fontWeight: 700 }}>P</div>
          <div style={{ fontSize: 88, fontWeight: 700 }}>{site.name}</div>
        </div>
        <div style={{ marginTop: 36, fontSize: 44, opacity: 0.95 }}>{site.tagline}</div>
        <div style={{ marginTop: 18, fontSize: 28, opacity: 0.75, maxWidth: 960 }}>Verified sellers · Live shopping · GCash, Maya &amp; COD · Nationwide delivery</div>
      </div>
    ),
    size,
  );
}

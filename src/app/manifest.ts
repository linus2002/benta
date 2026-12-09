import type { MetadataRoute } from "next";
import { site } from "@/config/site";

/** Makes the site installable ("Add to Home screen") on Android, iOS and desktop. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: site.name,
    short_name: site.name,
    description: site.description,
    start_url: "/?source=pwa",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#ffffff",
    theme_color: "#0f766e",
    lang: "en-PH",
    categories: ["shopping"],
    icons: [
      { src: "/icons/192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/512", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/512?maskable=1", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "My orders", url: "/account/orders" },
      { name: "Flash deals", url: "/flash-deals" },
      { name: "Seller Center", url: "/seller" },
      { name: "Rider app", url: "/rider" },
    ],
  };
}

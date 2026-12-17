import type { MetadataRoute } from "next";

/** Installable web app manifest for Windows desktop and Android tablets (D-027, D-065). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "POS · Point of Sale",
    short_name: "POS",
    description: "Point of sale and back office for Bangladesh retail shops",
    start_url: "/pos",
    scope: "/",
    display: "standalone",
    background_color: "#f8fafc",
    theme_color: "#047857",
    icons: [
      {
        src: "/icon-192.svg",
        sizes: "192x192",
        type: "image/svg+xml",
        purpose: "any",
      },
      {
        src: "/icon-512.svg",
        sizes: "512x512",
        type: "image/svg+xml",
        purpose: "maskable",
      },
    ],
  };
}

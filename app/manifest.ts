import type { MetadataRoute } from "next";

import { STARTUP_BACKGROUND } from "@/lib/startup-images";

/** Installs Roam as a full-screen app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Roam",
    short_name: "Roam",
    description: "Plan trips day by day, together.",
    // The home page sends signed-in users from this URL straight to their trips.
    start_url: "/?source=pwa",
    scope: "/",
    display: "standalone",
    // Behind the icon while the app opens on Android, the same as on an iPhone.
    background_color: STARTUP_BACKGROUND,
    theme_color: "#ffffff",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}

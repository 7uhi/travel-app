import type { Metadata, Viewport } from "next";
import { Figtree, Gabarito } from "next/font/google";

import { STARTUP_IMAGES } from "@/lib/startup-images";

import "./globals.css";

const gabarito = Gabarito({
  subsets: ["latin"],
  variable: "--font-gabarito",
});

const figtree = Figtree({
  subsets: ["latin"],
  variable: "--font-figtree",
});

export const metadata: Metadata = {
  title: { default: "Roam — travel planner", template: "%s — Roam" },
  description: "Plan trips day by day, together.",
  applicationName: "Roam",
  appleWebApp: {
    capable: true,
    title: "Roam",
    statusBarStyle: "default",
    startupImage: STARTUP_IMAGES.map(({ file, media }) => ({ url: `/startup/${file}`, media })),
  },
  // Next only writes the name without "apple-", and iPhones can skip the
  // startup image without this one.
  other: { "apple-mobile-web-app-capable": "yes" },
};

// Android shrinks the layout for the keyboard, so dialogs stay reachable.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  interactiveWidget: "resizes-content",
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#141d33" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${gabarito.variable} ${figtree.variable}`}>
      <body className="min-h-dvh font-sans">{children}</body>
    </html>
  );
}

import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource-variable/noto-sans-bengali";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";

import type { Metadata, Viewport } from "next";
import { Suspense } from "react";

import { AppProviders } from "@/components/providers/app-providers";
import { defaultLocale } from "@/i18n/config";

// Fonts are self-hosted from @fontsource (D-070): no request to Google at build or run time.
export const metadata: Metadata = {
  title: { default: "POS", template: "%s · POS" },
  description: "Point of sale and back office for Bangladesh retail shops",
  applicationName: "POS",
  appleWebApp: {
    capable: true,
    title: "POS",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  themeColor: "#047857",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang={defaultLocale} className="h-full">
      <body className="min-h-full">
        {/* The language comes from a cookie, which is request data under Cache Components. */}
        <Suspense>
          <AppProviders>{children}</AppProviders>
        </Suspense>
      </body>
    </html>
  );
}

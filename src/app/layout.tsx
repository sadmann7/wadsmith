import "@/styles/globals.css";
import type { Metadata, Viewport } from "next";

import { AppPreferences } from "@/components/app-preferences";
import { fontMono, fontSans } from "@/lib/fonts";
import { siteUrl } from "@/lib/site";

const description =
  "Build Doom maps in your browser, then play them in the real engine.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: "Wadsmith", template: "%s · Wadsmith" },
  description,
  applicationName: "Wadsmith",
  alternates: { canonical: "./" },
  openGraph: {
    type: "website",
    siteName: "Wadsmith",
    title: "Wadsmith",
    description,
  },
  twitter: {
    card: "summary_large_image",
    title: "Wadsmith",
    description,
  },
};

export const viewport: Viewport = {
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f7f9" },
    { media: "(prefers-color-scheme: dark)", color: "#14181d" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${fontSans.variable} ${fontMono.variable}`}
      suppressHydrationWarning
    >
      <body>
        <AppPreferences>{children}</AppPreferences>
      </body>
    </html>
  );
}

import type { Metadata } from "next";

import { LandingPage } from "@/components/landing/landing-page";

const title = "Wadsmith: a Doom map editor in your browser";
const description =
  "Draw a Doom map in your browser, then play it in a real Doom engine. Free, with no account needed.";

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  openGraph: { type: "website", siteName: "Wadsmith", title, description },
  twitter: { card: "summary_large_image", title, description },
};

export default function Page() {
  return <LandingPage />;
}

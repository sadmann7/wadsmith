import type { Metadata } from "next";

import { EditorLoader } from "@/components/editor-loader";

const title = "Wadsmith: a Doom map editor in your browser";
const description =
  "Draw rooms from above, walk them in 3D, then press Play to fight through them in a real Doom engine. Free, with nothing to install.";

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  openGraph: { type: "website", siteName: "Wadsmith", title, description },
  twitter: { card: "summary_large_image", title, description },
};

export default function Page() {
  return <EditorLoader />;
}

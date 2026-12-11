import type { Metadata } from "next";

import { EditorLoader } from "@/components/editor-loader";

export const metadata: Metadata = {
  title: "Episodes",
  description:
    "Your Wadsmith episodes and maps, saved in this browser. Open one to edit it, play it or build a WAD.",
};

export default function EpisodesPage() {
  return <EditorLoader />;
}

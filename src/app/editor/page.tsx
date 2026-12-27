import type { Metadata } from "next";

import { EditorLoader } from "@/components/editor-loader";

export const metadata: Metadata = {
  title: "Editor",
  description:
    "Draw rooms from above, walk them in 3D, then press Play to fight through them in a real Doom engine. Free, with nothing to install.",
};

export default function Page() {
  return <EditorLoader />;
}

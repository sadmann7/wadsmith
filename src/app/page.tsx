import { EditorPage } from "@/components/editor-page";
import { SiteStrip } from "@/components/site-strip";

export default function Page() {
  return (
    <EditorPage>
      <SiteStrip
        path="/"
        title="Wadsmith"
        description="A Doom map editor for the browser. Draw rooms from above, walk them in 3D, then play them in the real engine."
        links={[
          { href: "/maps", label: "Featured maps" },
          { href: "/source", label: "Source" },
        ]}
      />
    </EditorPage>
  );
}

import type { Metadata } from "next";

import { EditorLoader } from "@/components/editor-loader";
import { EditorPage } from "@/components/editor-page";
import { SiteStrip } from "@/components/site-strip";
import { featuredMaps } from "@/lib/map/featured";

export async function generateMetadata({
  params,
}: PageProps<"/maps/[id]">): Promise<Metadata> {
  const { id } = await params;
  const entry = featuredMaps.find((item) => item.id === id);
  return entry
    ? { title: entry.title, description: entry.blurb }
    : { title: "Featured maps" };
}

export default async function FeaturedMapPage({
  params,
}: PageProps<"/maps/[id]">) {
  const { id } = await params;
  const entry = featuredMaps.find((item) => item.id === id);
  if (!entry) return <EditorLoader />;
  return (
    <EditorPage>
      <SiteStrip
        path={`/maps/${entry.id}`}
        title={entry.title}
        description={entry.blurb}
        links={[
          { href: "/maps", label: "All featured maps" },
          { href: "/", label: "Wadsmith" },
        ]}
      />
    </EditorPage>
  );
}

import type { MetadataRoute } from "next";

import { featuredMaps } from "@/lib/map/featured";
import { siteUrl } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const paths = [
    "/",
    "/editor",
    "/maps",
    ...featuredMaps.map((entry) => `/maps/${entry.id}`),
    "/source",
  ];
  return paths.map((path) => ({ url: new URL(path, siteUrl).href }));
}

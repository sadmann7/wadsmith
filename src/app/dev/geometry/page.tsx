import type { Metadata } from "next";

import { notFound } from "next/navigation";

import { GeometryLoader } from "@/components/graph/geometry-loader";

export const metadata: Metadata = {
  title: "Geometry prototype",
  robots: { index: false },
};

// Production serves this only when the build opts in.
export default function GeometryPrototypePage() {
  if (
    process.env.NODE_ENV === "production" &&
    process.env.NEXT_PUBLIC_GEOMETRY_PROTOTYPE !== "1"
  ) {
    notFound();
  }
  return <GeometryLoader />;
}

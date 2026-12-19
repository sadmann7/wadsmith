"use client";

import dynamic from "next/dynamic";

const GeometryEditor = dynamic(
  () => import("./geometry-editor").then((module) => module.GeometryEditor),
  {
    ssr: false,
    loading: () => (
      <div className="p-4 text-muted-foreground" role="status">
        Loading prototype…
      </div>
    ),
  },
);

export function GeometryLoader() {
  return <GeometryEditor />;
}

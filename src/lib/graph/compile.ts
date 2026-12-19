import { compileGraphLumps } from "@/lib/wad/compile-graph";
import { packWad } from "@/lib/wad/pack";

import type { MapGraph } from "./types";

export { compileGraphLumps };

export function compileGraph(graph: MapGraph, slot = "MAP01") {
  const level = graph.complevel ?? "vanilla";
  return packWad([
    ...compileGraphLumps(graph, slot),
    {
      name: "COMPLVL",
      data: Uint8Array.from(level, (c) => c.charCodeAt(0)),
    },
  ]);
}

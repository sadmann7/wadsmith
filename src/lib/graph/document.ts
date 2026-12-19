import { MapFileError } from "@/lib/map/file-error";
import { parseMapFile } from "@/lib/map/storage";

import type { MapGraph } from "./types";

import { graphFromRooms } from "./convert";
import { graphFormat, graphVersion, parseGraph } from "./storage";

export type MapSource = "rooms" | "graph";

// Opens either kind of saved map. A room map goes through the compiler, so
// it opens as the sectors the game would see.
export function readMapDocument(text: string): {
  graph: MapGraph;
  source: MapSource;
} {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new MapFileError("The file isn't valid JSON.");
  }
  const file = data as Record<string, unknown>;
  if (typeof file !== "object" || file === null) {
    throw new MapFileError("The file is missing.");
  }
  if (file.format === graphFormat) {
    if (file.version !== graphVersion) {
      throw new MapFileError("This map was saved by a different version.");
    }
    return { graph: parseGraph(file.map), source: "graph" };
  }
  const map = parseMapFile(text);
  if (map.graph) {
    const graph = { ...map.graph };
    delete graph.rooms;
    return {
      graph: {
        ...graph,
        ...(map.name ? { name: map.name } : {}),
        ...(map.complevel ? { complevel: map.complevel } : {}),
      },
      source: "graph",
    };
  }
  return { graph: graphFromRooms(map), source: "rooms" };
}

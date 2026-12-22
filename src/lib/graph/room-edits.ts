import type { GameMap } from "@/lib/map/types";

import type { MapGraph } from "./types";

import { getHasFeatures, reconcileFeatures } from "./features";
import { opensFloor } from "./floors";
import { reconcileRooms } from "./reconcile";
import { graphMap, roomsView } from "./rooms-view";
import { checkGraphChange } from "./storage";

export type RoomEdit = { map: GameMap } | { problem: string };

export const graphMapNote =
  "This map keeps its linedefs and sectors, so it builds exactly as they are. Room edits change only the lines and sectors they reach.";

// An edit made to the rooms of a map that keeps its graph lands in the graph,
// and the rooms shown are read from it again. Switching between rooms and
// the graph happens only when asked, never as a side effect of an edit.
export function landRoomEdit(
  before: GameMap,
  after: GameMap,
  { isModelChange = false } = {},
): RoomEdit {
  if (after === before || isModelChange) return { map: after };
  if (Boolean(before.graph) !== Boolean(after.graph)) {
    return {
      problem:
        "That edit would have changed how the map is kept, so nothing changed.",
    };
  }
  if (!before.graph) return { map: after };
  const { graph } = before;
  // An edit made on the graph itself already holds what it changes.
  if (after.graph && after.graph !== graph) {
    if (!getFits(graph, after.graph)) return { problem: tooBig };
    return opensFloor(graph, after.graph)
      ? {
          problem: "That edit would have left a room open, so nothing changed.",
        }
      : { map: graphMap(after.graph, after) };
  }
  const landed = getHasFeatures(after)
    ? reconcileFeatures(graph, roomsView(graph), after)
    : reconcileRooms(graph, roomsView(graph), after, { isSectorWide: true });
  if ("problem" in landed) return landed;
  const { graph: records, view } = landed;
  if (!getFits(graph, records)) return { problem: tooBig };
  return {
    map: {
      ...(after.complevel ? { complevel: after.complevel } : {}),
      ...(after.name !== undefined ? { name: after.name } : {}),
      ...view.map,
      ...(after.notes ? { notes: after.notes } : {}),
      graph: records,
    },
  };
}

const tooBig =
  "That edit goes past what Doom's map format can hold, so nothing changed.";

function getFits(before: MapGraph, after: MapGraph) {
  try {
    checkGraphChange(before, after);
    return true;
  } catch {
    return false;
  }
}

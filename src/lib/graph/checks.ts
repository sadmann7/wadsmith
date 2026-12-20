import type { GameMap } from "@/lib/map/types";
import type { MapIssue } from "@/lib/map/validate";

import {
  generalizedKind,
  generalizedTrigger,
  sectorSpecialPatch,
} from "@/lib/map/boom";
import { sectorAt } from "@/lib/map/geometry";
import {
  actionForSpecial,
  endsLevel,
  getIsTeleport,
  lineUsesTag,
} from "@/lib/map/lines";

import type { GraphLine, MapGraph } from "./types";

import { roomsView, sectorOfRoom } from "./rooms-view";

export function graphHasTag(graph: MapGraph, tag: number) {
  return Object.values(graph.sectors).some((sector) => sector.tag === tag);
}

// Whether a sector the rooms don't show has the tag, so what stands in it
// isn't known.
export function graphHidesTag(map: GameMap, tag: number) {
  const { graph } = map;
  if (!graph) return false;
  const shown = new Set(
    map.sectors.map((room) => sectorOfRoom(graph, room.id)),
  );
  return Object.entries(graph.sectors).some(
    ([id, sector]) => sector.tag === tag && !shown.has(id),
  );
}

// Rooms show an exit only on a line or sector they can show, and a level also
// ends at one they can't.
export function graphHasExit(graph: MapGraph) {
  return (
    Object.values(graph.lines).some((line) => {
      const action = actionForSpecial(line.special, line.tag);
      return action !== undefined && endsLevel(action.kind);
    }) ||
    Object.values(graph.sectors).some(
      (sector) =>
        sectorSpecialPatch(sector.special).effect === "damage-20-exit",
    )
  );
}

// What's wrong with the specials on lines the rooms don't show, which the
// checks of the rooms never see. A file from another editor may hold these on
// purpose, so none of them stops a build.
export function graphWarnings(map: GameMap): MapIssue[] {
  const { graph } = map;
  if (!graph) return [];
  const view = roomsView(graph);
  const found: MapIssue[] = [];
  let landings: Set<string> | null | undefined;
  Object.entries(graph.lines).forEach(([id, line], index) => {
    if (view.lines.has(id) || line.special === 0) return;
    const use = specialUse(line);
    if (!use) return;
    const add = (kind: string, message: string) =>
      found.push({
        id: `${kind}:${id}`,
        message: `Linedef ${index}: ${message}`,
      });
    if (use.trigger === "door") {
      if (line.back === null) {
        add(
          "line-door",
          "a press-to-open door needs a sector behind the line.",
        );
      }
      return;
    }
    if (!use.usesTag) return;
    if (line.tag === 0) {
      add("line-target", "it does nothing until it has a sector to act on.");
    } else if (!graphHasTag(graph, line.tag)) {
      add("line-tag", `no sector has its tag, ${line.tag}.`);
    } else if (use.teleports) {
      landings ??= teleportLandings(map, graph);
      const tagged = Object.entries(graph.sectors).filter(
        ([, sector]) => sector.tag === line.tag,
      );
      if (landings && !tagged.some(([sector]) => landings?.has(sector))) {
        add(
          "line-teleport",
          "place a teleport destination in the sector it teleports to.",
        );
      }
    }
  });
  return found;
}

function specialUse(line: GraphLine) {
  const action = actionForSpecial(line.special, line.tag);
  if (action) {
    return {
      trigger: action.trigger,
      usesTag: lineUsesTag(action),
      teleports: getIsTeleport(action.kind),
    };
  }
  if (!generalizedKind(line.special)) return null;
  const { trigger } = generalizedTrigger(line.special);
  return { trigger, usesTag: trigger !== "door", teleports: false };
}

const teleportDestination = 14;

// The sectors a teleport destination stands in, or null when one stands
// where no room is shown, so its sector isn't known.
function teleportLandings(map: GameMap, graph: MapGraph) {
  const sectors = new Set<string>();
  for (const thing of Object.values(graph.things)) {
    if (thing.type !== teleportDestination) continue;
    const room = sectorAt(map, thing);
    const sector = room ? sectorOfRoom(graph, room.id) : null;
    if (!sector) return null;
    sectors.add(sector);
  }
  return sectors;
}

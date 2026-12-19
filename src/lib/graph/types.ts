import type { Complevel, GameMap, Point } from "@/lib/map/types";

// Coordinates are the editor's, with y running south. A side faces the
// left of its line's direction here, which is the right in Doom's y-up space.
export interface GraphLine {
  from: string;
  to: string;
  front: string;
  back: string | null;
  flags: number;
  special: number;
  tag: number;
}

export interface GraphSide {
  sector: string;
  upper: string;
  lower: string;
  middle: string;
  offsetX: number;
  offsetY: number;
}

export interface GraphSector {
  name?: string;
  floor: number;
  ceiling: number;
  floorTexture: string;
  ceilingTexture: string;
  light: number;
  special: number;
  tag: number;
}

export type GraphThing = Point & { type: number; angle: number; flags: number };

export interface StoredLump {
  name: string;
  // The lump's bytes as base64 text.
  data: string;
}

export interface MapGraph {
  name?: string;
  complevel?: Complevel;
  vertices: Record<string, Point>;
  lines: Record<string, GraphLine>;
  sides: Record<string, GraphSide>;
  sectors: Record<string, GraphSector>;
  things: Record<string, GraphThing>;
  // The rooms a map was converted from, kept so going back gives them back
  // exactly.
  rooms?: GameMap;
  // The map's lumps as its WAD had them, which it builds as while its records
  // are still the ones read from them.
  source?: StoredLump[];
  // Lumps from the map's WAD that belong to no map, like credits and music,
  // which go out with it.
  kept?: StoredLump[];
  // UMAPINFO fields from the map's WAD that its settings don't hold, as the
  // WAD wrote them.
  info?: [string, string][];
}

export const lineTwoSided = 0x0004;

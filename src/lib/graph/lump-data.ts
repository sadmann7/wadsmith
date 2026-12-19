import type { StoredLump } from "./types";

// Lumps are kept as base64 text, so a map saves as JSON the same way in the
// browser, in a backup and in a map file.
export function storeLump(name: string, data: Uint8Array): StoredLump {
  let text = "";
  for (let at = 0; at < data.length; at += 0x8000) {
    text += String.fromCharCode(...data.subarray(at, at + 0x8000));
  }
  return { name, data: btoa(text) };
}

export function lumpData({ data }: StoredLump) {
  const text = atob(data);
  const bytes = new Uint8Array(text.length);
  for (let at = 0; at < text.length; at += 1) bytes[at] = text.charCodeAt(at);
  return bytes;
}

const classicParts = [
  "THINGS",
  "LINEDEFS",
  "SIDEDEFS",
  "VERTEXES",
  "SEGS",
  "SSECTORS",
  "NODES",
  "SECTORS",
  "REJECT",
  "BLOCKMAP",
];
const filledParts = [
  "LINEDEFS",
  "SIDEDEFS",
  "VERTEXES",
  "SEGS",
  "SSECTORS",
  "SECTORS",
];
const subsectorSize = 4;

export function getIsMapPart(name: string) {
  return classicParts.includes(name);
}

// A map's own lumps build it only with nodes. Ports rebuild a missing reject
// table or blockmap, but not missing nodes, and a map of one subsector has
// no nodes to write.
export function getIsWholeMap(lumps: { name: string; size: number }[]) {
  const sizes = new Map(lumps.map((lump) => [lump.name, lump.size]));
  const size = (name: string) => sizes.get(name) ?? 0;
  return (
    sizes.size === lumps.length &&
    lumps.every((lump) => getIsMapPart(lump.name)) &&
    sizes.has("THINGS") &&
    sizes.has("NODES") &&
    filledParts.every((name) => size(name) > 0) &&
    (size("NODES") > 0 || size("SSECTORS") === subsectorSize)
  );
}

// One UMAPINFO value as ports read it: quoted strings without line breaks,
// words and numbers, separated by commas.
export const umapinfoValue =
  /^(?:"[^"\r\n]*"|[\w.+-]+)(?:\s*,\s*(?:"[^"\r\n]*"|[\w.+-]+))*$/;

export const lumpName = /^[A-Z0-9_\-\\[\]]{1,8}$/;
const unkeptLump =
  /^(PNAMES|TEXTURE[12]|UMAPINFO|MAPINFO|ZMAPINFO|COMPLVL|DEHACKED|[PFS]{1,2}\d?_(START|END)|GL_.*|MAP\d\d|E\dM\d)$/;

// A lump kept with a map goes out beside the lumps every build writes, so it
// can't be one of those, a map, or a range marker.
export function getIsKeptLumpName(name: string) {
  return lumpName.test(name) && !unkeptLump.test(name) && !getIsMapPart(name);
}

import { defined } from "@/lib/defined";
import { getIsMapLump } from "@/lib/engine/game";

export interface MapinfoLevel {
  slot: string;
  title: string | null;
  fields: [string, string][];
}

const topLevel =
  /^(map|defaultmap|adddefaultmap|gamedefaults|clusterdef|episode|clearepisodes|skill|clearskills|gameinfo|intermission|doomednums|spawnnums|conversationids|automap|automap_overlay|damagetype|include)\b/i;
const header =
  /^map\s+(\w+)\s*(?:lookup\s+(?:"[^"]*"|[^\s{]+)|"([^"]*)")?\s*(\{)?/i;

// Reads the levels of a ZDoom MAPINFO or ZMAPINFO lump, in either the old
// line syntax or the newer one with braces and equals signs.
export function readMapinfo(source: string): MapinfoLevel[] {
  const levels: MapinfoLevel[] = [];
  let level: MapinfoLevel | null = null;
  let isBlock = false;
  let isOpening = false;
  for (const raw of withoutComments(source).split(/\r?\n/)) {
    let line = raw.trim();
    if (!line) continue;
    const opened = header.exec(line);
    if (opened && !isBlock) {
      const slot = opened[1].toUpperCase();
      level = getIsMapLump(slot)
        ? { slot, title: opened[2] ?? null, fields: [] }
        : null;
      if (level) levels.push(level);
      isBlock = Boolean(opened[3]);
      isOpening = !isBlock;
      line = line.slice(opened[0].length).trim();
      if (!line) continue;
    }
    if (isOpening && line.startsWith("{")) {
      isBlock = true;
      isOpening = false;
      line = line.slice(1).trim();
      if (!line) continue;
    }
    isOpening = false;
    if (isBlock) {
      const closes = line.indexOf("}");
      if (closes >= 0) {
        if (level) addFields(level, line.slice(0, closes));
        isBlock = false;
        level = null;
        continue;
      }
      if (level) addFields(level, line);
      continue;
    } else if (topLevel.test(line)) {
      level = null;
      continue;
    }
    if (level) addField(level, line);
  }
  return levels;
}

// A block can hold several settings on one line, as in { par = 30 next = "MAP02" }.
function addFields(level: MapinfoLevel, line: string) {
  const starts = [...line.matchAll(/(?:^|\s)([A-Za-z_]\w*)\s*=/g)].map(
    (match) => defined(match.index),
  );
  if (starts.length === 0) {
    addField(level, line);
    return;
  }
  starts.forEach((start, at) => {
    addField(level, line.slice(start, starts[at + 1] ?? line.length));
  });
}

// MAPINFO's names for the settings UMAPINFO also has, so a setting reads the
// same whichever lump it came from.
const sameAs: Record<string, string> = {
  par: "partime",
  sky1: "skytexture",
  secretnext: "nextsecret",
  titlepatch: "levelpic",
};

function addField(level: MapinfoLevel, line: string) {
  const match = /^([A-Za-z_]\w*)\s*(?:=\s*)?(.*)$/.exec(line.trim());
  if (!match) return;
  const name = match[1].toLowerCase();
  const key = sameAs[name] ?? name;
  const values = [...match[2].matchAll(/"([^"]*)"|([^\s,"]+)/g)].map(
    (part) => part[1] ?? part[2],
  );
  const value =
    key === "skytexture" ? (values[0] ?? "") : values.join(" ").trim();
  level.fields.push([key, value]);
}

function withoutComments(source: string) {
  return source.replace(
    /("[^"\n]*")|\/\*[\s\S]*?\*\/|\/\/.*$|;.*$/gm,
    (_, quoted) => quoted ?? "",
  );
}

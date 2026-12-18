import { getIsMapLump } from "@/lib/engine/game";

export interface MapinfoLevel {
  slot: string;
  title: string | null;
  fields: [string, string][];
}

const topLevel =
  /^(map|defaultmap|adddefaultmap|gamedefaults|clusterdef|episode|clearepisodes|skill|clearskills|gameinfo|intermission|doomednums|spawnnums|conversationids|automap|automap_overlay|damagetype|include)\b/i;
const header = /^map\s+(\w+)\s*(?:(lookup)\s+)?(?:"([^"]*)")?\s*(\{)?/i;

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
        ? { slot, title: opened[2] ? null : (opened[3] ?? null), fields: [] }
        : null;
      if (level) levels.push(level);
      isBlock = Boolean(opened[4]);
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
        if (level) addField(level, line.slice(0, closes));
        isBlock = false;
        level = null;
        continue;
      }
    } else if (topLevel.test(line)) {
      level = null;
      continue;
    }
    if (level) addField(level, line);
  }
  return levels;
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
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/("[^"]*")|\/\/.*$|;.*$/gm, (_, quoted) => quoted ?? "");
}

import type {
  Complevel,
  GameMap,
  LineSettings,
  LineSide,
  Point,
  Sector,
  Thing,
  ThingSkill,
} from "@/lib/map/types";

import { defined } from "@/lib/defined";
import {
  defaultGame,
  engineSlot,
  type GameInfo,
  indexSlot,
  slotCount,
} from "@/lib/engine/game";
import { lumpData, umapinfoValue } from "@/lib/graph/lump-data";
import { sectorSpecialOf } from "@/lib/map/boom";
import { doorTrackOf, thingCatalog } from "@/lib/map/catalog";
import { getBlocksPlayer, higherLevel } from "@/lib/map/complevel";
import {
  compiledSectorTags,
  isDoorSecret,
  liftLowestNeighbor,
} from "@/lib/map/edit";
import { formatLimitMessage, formatLimits } from "@/lib/map/format-limits";
import {
  engineOrder,
  loopEdges,
  sectorContainers,
  sectorDetails,
  sectorLoops,
  sectorVertices,
  wallKey,
  wallPartTexture,
  wallTextureOf,
} from "@/lib/map/geometry";
import {
  doorSpecial,
  liftRoomSpecial,
  lineSpecial,
  switchSpecial,
} from "@/lib/map/lines";

import { buildBlockmap } from "./blockmap";
import { compileGraphLumps } from "./compile-graph";
import { getUsesCustomThings, modLumps } from "./custom-things";
import { type Box, buildNodes, type NodeLine } from "./nodes";
import { packWad } from "./pack";
import { textureLumps, type TextureSource } from "./resources";

export const mapLumpName = "MAP01";
const lineBlocksPlayer = 0x0001;

const lineTwoSided = 0x0004;

const lineLowerUnpegged = 0x0010;
const lineSecret = 0x0020;
const lineHidden = 0x0080;

const specialScrollLeft = 48;

const noSidedef = 0xffff;

export interface Lump {
  name: string;
  data: Uint8Array;
}

class LumpWriter {
  private bytes: number[] = [];

  int16(value: number) {
    const word = Math.round(value) & 0xffff;
    this.bytes.push(word & 0xff, word >> 8);
    return this;
  }

  name(value: string) {
    for (let index = 0; index < 8; index += 1) {
      this.bytes.push(value.charCodeAt(index) || 0);
    }
    return this;
  }

  finish() {
    return Uint8Array.from(this.bytes);
  }
}

export function toDoom(point: Point): Point {
  return { x: Math.round(point.x), y: -Math.round(point.y) };
}

type LevelLine = NodeLine & { wall: string; control?: boolean };

interface WallSide {
  sector: number;
  from: string;
  to: string;
  pillar: boolean;
  detail: boolean;
}

export function buildLevel(
  map: GameMap,
  isOneSector: (a: Sector, b: Sector) => boolean = () => false,
) {
  const used = new Set(map.sectors.flatMap(sectorVertices));
  const vertexIds = Object.keys(map.vertices).filter((id) => used.has(id));
  const vertexIndex = new Map(vertexIds.map((id, index) => [id, index]));
  const vertices = vertexIds.map((id) => toDoom(map.vertices[id]));
  const { sectors } = map;
  const indexOf = new Map(sectors.map((sector, index) => [sector.id, index]));
  const containers = sectorContainers(map);

  const sides = new Map<string, WallSide[]>();
  sectors.forEach((sector, index) => {
    sectorLoops(sector).forEach((loop, at) => {
      for (const { from, to } of loopEdges(engineOrder(map, loop, at > 0))) {
        const key = wallKey(from, to);
        sides.set(key, [
          ...(sides.get(key) ?? []),
          { sector: index, from, to, pillar: at > 0, detail: false },
        ]);
      }
    });
    for (const { from, to } of sectorDetails(sector)) {
      const key = wallKey(from, to);
      sides.set(key, [
        ...(sides.get(key) ?? []),
        { sector: index, from, to, pillar: false, detail: true },
      ]);
    }
  });

  // A room drawn against a pillar covers that side of it, so the wall there
  // is the room's alone.
  const covers = (room: WallSide, pillar: WallSide) =>
    pillar.pillar &&
    containers.get(sectors[room.sector].id) === sectors[pillar.sector];

  const lines: LevelLine[] = [];
  for (const [wall, listed] of sides) {
    if (listed.some((item) => item.detail)) {
      const [side] = listed;
      if (listed.length > 1) {
        throw new Error(
          `${sectors[side.sector].name} has a line on one of its walls.`,
        );
      }
      lines.push({
        start: defined(vertexIndex.get(side.from)),
        end: defined(vertexIndex.get(side.to)),
        frontSector: side.sector,
        backSector: side.sector,
        wall,
      });
      continue;
    }
    let list = listed;
    let covered = false;
    if (listed.length === 2) {
      const [a, b] = listed;
      if (covers(a, b)) {
        list = [a];
        covered = true;
      } else if (covers(b, a)) {
        list = [b];
        covered = true;
      }
    }
    const [side, other] = list;
    if (list.length > 2) {
      throw new Error(
        `${sectors[side.sector].name} shares a wall with two rooms.`,
      );
    }
    if (other && other.from === side.from) {
      throw new Error(
        `${sectors[side.sector].name} overlaps another room's wall.`,
      );
    }
    const start = defined(vertexIndex.get(side.from));
    const end = defined(vertexIndex.get(side.to));
    // A room drawn inside another opens onto it wherever no other room
    // shares the wall.
    const container =
      side.pillar || covered || map.lines?.[wall]?.solid
        ? null
        : containers.get(sectors[side.sector].id);
    const behind =
      other?.sector ?? (container ? defined(indexOf.get(container.id)) : null);
    if (behind === null) {
      lines.push({
        start,
        end,
        frontSector: side.sector,
        backSector: null,
        wall,
      });
      continue;
    }
    const front = sectors[side.sector];
    const back = sectors[behind];
    if (front.door && back.door && !isOneSector(front, back)) {
      throw new Error(`${front.name} touches another door.`);
    }
    // The engine opens the sector behind a used line, so doors and use-triggered
    // lifts stay on the back, and a line's chosen front room ends up in front.
    const liftUse =
      front.lift?.trigger === "use" &&
      !back.door &&
      !back.lift &&
      !map.lines?.[wall]?.front;
    const flipped =
      front.door ||
      (!back.door && (map.lines?.[wall]?.front === back.id || liftUse));
    lines.push(
      flipped
        ? {
            start: end,
            end: start,
            frontSector: behind,
            backSector: side.sector,
            wall,
          }
        : { start, end, frontSector: side.sector, backSector: behind, wall },
    );
  }

  return { vertices, sectors, lines };
}

export interface EpisodeLevel {
  slot: string;
  map: GameMap;
  lumps?: Lump[] | null;
  par?: number | null;
  music?: string;
  sky?: string;
  intertext?: string;
}

const episodeSlot = /^E(\d)M(\d)$/;

// Without nodes, the lumps hold the map's records only, for reading back
// rather than playing.
export function compileLumps(
  map: GameMap,
  slot = mapLumpName,
  {
    hasNodes = true,
    isOneSector,
  }: {
    hasNodes?: boolean;
    isOneSector?: (a: Sector, b: Sector) => boolean;
  } = {},
): Lump[] {
  if (map.graph) return compileGraphLumps(map.graph, slot);
  const built = buildLevel(map, isOneSector);
  const { vertices, sectors, lines, tags } = withLiftControls(
    built,
    map,
    sectorTags(map, built.sectors),
  );
  const bsp = hasNodes
    ? buildNodes(vertices, lines)
    : { vertices, segs: [], subsectors: [], nodes: [] };

  const things = new LumpWriter();
  for (const thing of map.things) {
    const at = toDoom(thing);
    things
      .int16(at.x)
      .int16(at.y)
      .int16(thing.angle)
      .int16(
        thing.kind === "custom"
          ? (thing.type ?? 0)
          : thingCatalog[thing.kind].doomType,
      )
      .int16(thingFlags(thing));
  }

  const linedefs = new LumpWriter();
  const sidedefs = new LumpWriter();
  let sideCount = 0;
  const writeSide = (
    sector: number,
    textures: { upper?: string; lower?: string; middle?: string },
    side: LineSide | undefined,
  ) => {
    sidedefs
      .int16(side?.offsetX ?? 0)
      .int16(side?.offsetY ?? 0)
      .name(textures.upper ?? "-")
      .name(textures.lower ?? "-")
      .name(textures.middle ?? "-")
      .int16(sector);
    sideCount += 1;
    return sideCount - 1;
  };
  const sectorTag = (id: string) =>
    tags[sectors.findIndex((sector) => sector.id === id)];
  const switches = new Map(
    map.switches.map((item) => [wallKey(item.from, item.to), item]),
  );
  for (const line of lines) {
    if (line.control) {
      const flags =
        lineHidden |
        lineBlocksPlayer |
        (line.backSector !== null ? lineTwoSided : 0);
      const front = writeSide(line.frontSector, {}, undefined);
      const back =
        line.backSector !== null
          ? writeSide(line.backSector, {}, undefined)
          : noSidedef;
      linedefs
        .int16(line.start)
        .int16(line.end)
        .int16(flags)
        .int16(0)
        .int16(0)
        .int16(front)
        .int16(back);
      continue;
    }
    const frontSector = sectors[line.frontSector];
    const settings = map.lines?.[line.wall];
    const sideOf = (sector: Sector) => settings?.sides?.[sector.id];
    let wired = false;
    let flags = lineBlocksPlayer;
    let special = 0;
    let tag = 0;
    let front: number;
    let back = noSidedef;

    if (line.backSector !== null) {
      const backSector = sectors[line.backSector];
      // A line inside a room shows only its middle texture, on both sides.
      const detail = line.backSector === line.frontSector;
      const door = detail ? undefined : backSector.door;
      const doorway = detail ? undefined : (door ?? frontSector.door);
      const doorSector = detail
        ? undefined
        : backSector.door
          ? backSector
          : frontSector.door
            ? frontSector
            : undefined;
      flags =
        lineTwoSided |
        (settings?.blocksAll ? lineBlocksPlayer : 0) |
        (doorSector && isDoorSecret(map, doorSector) ? lineSecret : 0);
      if (door?.opensBy === "use" && !settings?.shut) {
        special = doorSpecial(door, map.complevel ?? "vanilla");
      } else if (!detail && !doorway && !settings?.shut) {
        const liftSide = liftLineTarget(map, frontSector, backSector, settings);
        if (liftSide?.lift) {
          special = liftRoomSpecial(liftSide.lift);
          tag = sectorTag(liftSide.id);
        }
      }
      // A door's face is the door's texture unless the side chose its own.
      const textures = (sector: Sector) =>
        detail
          ? { middle: sideOf(sector)?.middle }
          : {
              upper: door
                ? (sideOf(sector)?.upper ?? door.texture)
                : wallPartTexture(map, sector, line.wall, "upper"),
              lower: wallPartTexture(map, sector, line.wall, "lower"),
              middle: doorway ? undefined : sideOf(sector)?.middle,
            };
      front = writeSide(
        line.frontSector,
        textures(frontSector),
        sideOf(frontSector),
      );
      back = writeSide(
        line.backSector,
        textures(backSector),
        sideOf(backSector),
      );
    } else if (frontSector.door) {
      // Door tracks and switch art stay put as the door moves unless the line
      // says otherwise.
      if (settings?.lowerFixed !== false) flags |= lineLowerUnpegged;
      front = writeSide(
        line.frontSector,
        {
          middle:
            sideOf(frontSector)?.middle ??
            frontSector.wallOverrides?.[line.wall] ??
            doorTrackOf(frontSector.door),
        },
        sideOf(frontSector),
      );
    } else {
      const item = switches.get(line.wall);
      const target = sectors.find((sector) => sector.id === item?.door);
      if (item && settings?.lowerFixed !== false) flags |= lineLowerUnpegged;
      const switched = item && target ? switchSpecial(target, item) : null;
      if (target && switched !== null) {
        wired = true;
        special = switched;
        tag = sectorTag(target.id);
      }
      front = writeSide(
        line.frontSector,
        { middle: item?.texture ?? wallTextureOf(frontSector, line.wall) },
        sideOf(frontSector),
      );
    }

    if (settings?.action && !wired) {
      special = lineSpecial(settings.action) ?? 0;
      tag = settings.action.tag;
    } else if (settings?.raw && !wired) {
      if (settings.raw.special) {
        special = settings.raw.special;
        tag = settings.raw.tag;
      } else if (special === 0) {
        tag = settings.raw.tag;
      }
    }
    if (settings?.scrolls && special === 0) special = specialScrollLeft;

    linedefs
      .int16(line.start)
      .int16(line.end)
      .int16(flags | lineFlags(settings))
      .int16(special)
      .int16(tag)
      .int16(front)
      .int16(back);
  }

  const vertexes = new LumpWriter();
  for (const vertex of bsp.vertices) {
    vertexes.int16(vertex.x).int16(vertex.y);
  }

  const segs = new LumpWriter();
  for (const seg of bsp.segs) {
    const line = lines[seg.line];
    const from = vertices[seg.side === 0 ? line.start : line.end];
    const to = vertices[seg.side === 0 ? line.end : line.start];
    const radians = Math.atan2(to.y - from.y, to.x - from.x);
    const turn =
      (radians < 0 ? radians + Math.PI * 2 : radians) / (Math.PI * 2);
    segs
      .int16(seg.start)
      .int16(seg.end)
      .int16(turn * 65536)
      .int16(seg.line)
      .int16(seg.side)
      .int16(seg.offset);
  }

  const ssectors = new LumpWriter();
  for (const subsector of bsp.subsectors) {
    ssectors.int16(subsector.count).int16(subsector.first);
  }

  const nodes = new LumpWriter();
  for (const node of bsp.nodes) {
    nodes.int16(node.x).int16(node.y).int16(node.dx).int16(node.dy);
    writeBox(nodes, node.rightBox);
    writeBox(nodes, node.leftBox);
    nodes.int16(node.rightChild).int16(node.leftChild);
  }

  const sectorLump = new LumpWriter();
  sectors.forEach((sector, index) => {
    sectorLump
      .int16(sector.floor)
      .int16(sector.door ? sector.floor : sector.ceiling)
      .name(sector.floorTexture)
      .name(sector.ceilingTexture)
      .int16(sector.light)
      .int16(sectorSpecialOf(sector))
      .int16(tags[index]);
  });

  const blockmapWords = hasNodes
    ? buildBlockmap(
        lines.map((line) => ({
          start: vertices[line.start],
          end: vertices[line.end],
        })),
      )
    : [];
  const blockmap = new LumpWriter();
  for (const word of blockmapWords ?? []) blockmap.int16(word);

  const lumps = [
    { name: slot, data: new Uint8Array() },
    { name: "THINGS", data: things.finish() },
    { name: "LINEDEFS", data: linedefs.finish() },
    { name: "SIDEDEFS", data: sidedefs.finish() },
    { name: "VERTEXES", data: vertexes.finish() },
    { name: "SEGS", data: segs.finish() },
    { name: "SSECTORS", data: ssectors.finish() },
    { name: "NODES", data: nodes.finish() },
    { name: "SECTORS", data: sectorLump.finish() },
    {
      name: "REJECT",
      data: new Uint8Array(Math.ceil((sectors.length * sectors.length) / 8)),
    },
    { name: "BLOCKMAP", data: blockmap.finish() },
  ];
  checkFormatLimits(lumps);
  return lumps;
}

// With a texture source, the WAD also carries the textures and flats the map
// uses that the game doesn't have. Lumps built ahead of time for the map skip
// building it again.
export function compileMap(
  map: GameMap,
  slot = mapLumpName,
  level: Omit<EpisodeLevel, "slot" | "map" | "lumps"> = {},
  textures?: TextureSource,
  built?: Lump[] | null,
) {
  const lumps = built ? withSlot(built, slot) : compileLumps(map, slot);
  const written = [
    ...lumps,
    ...customLumps(lumps, [level], textures),
    ...customThingLumps([map], textures),
  ];
  return packWad([
    ...written,
    ...keptLumps([map], written),
    ...umapinfoLump([{ slot, map, ...level }], defaultGame),
    complevelLump([map]),
  ]);
}

// Lumps built ahead of time keep their data and take the slot they're packed
// under.
export function compileEpisode(
  maps: EpisodeLevel[],
  game: GameInfo = defaultGame,
  textures?: TextureSource,
) {
  const lumps = maps.flatMap(({ slot, map, lumps: built }) =>
    built ? withSlot(built, slot) : compileLumps(map, slot),
  );
  const written = [
    ...lumps,
    ...customLumps(lumps, maps, textures),
    ...customThingLumps(
      maps.map(({ map }) => map),
      textures,
    ),
  ];
  return packWad([
    ...written,
    ...keptLumps(
      maps.map(({ map }) => map),
      written,
    ),
    ...umapinfoLump(maps, game),
    complevelLump(maps.map(({ map }) => map)),
  ]);
}

function checkFormatLimits(lumps: Lump[]) {
  for (const { lump, size, what, limit } of formatLimits) {
    const count =
      (lumps.find((item) => item.name === lump)?.data.length ?? 0) / size;
    if (count > limit) {
      throw new Error(formatLimitMessage(what, count, limit));
    }
  }
}

function withSlot(lumps: Lump[], slot: string): Lump[] {
  return [{ name: slot, data: new Uint8Array() }, ...lumps.slice(1)];
}

function customLumps(
  lumps: Lump[],
  levels: Pick<EpisodeLevel, "sky">[],
  textures: TextureSource | undefined,
) {
  if (!textures) return [];
  return textureLumps(
    lumps,
    textures,
    levels.flatMap((level) => level.sky ?? []),
  );
}

function customThingLumps(
  maps: GameMap[],
  textures: TextureSource | undefined,
) {
  if (!textures || !getUsesCustomThings(maps)) return [];
  return modLumps(textures.resources);
}

const thingSkillFlags: Record<ThingSkill, number> = {
  easy: 0x0001,
  medium: 0x0002,
  hard: 0x0004,
};
const thingOnAllSkills = 0x0007;
const thingAmbush = 0x0008;
const thingMultiplayer = 0x0010;
const thingNotDeathmatch = 0x0020;
const thingNotCoop = 0x0040;
const thingFriendly = 0x0080;

function thingFlags(thing: Thing) {
  const skills = thing.skills
    ? thing.skills.reduce((flags, skill) => flags | thingSkillFlags[skill], 0)
    : thingOnAllSkills;
  const enemy =
    thing.kind === "custom" || thingCatalog[thing.kind].category === "enemy";
  return (
    skills |
    (enemy && thing.ambush ? thingAmbush : 0) |
    (thing.multiplayer ? thingMultiplayer : 0) |
    (thing.notDeathmatch ? thingNotDeathmatch : 0) |
    (thing.notCoop ? thingNotCoop : 0) |
    (enemy && thing.friendly ? thingFriendly : 0)
  );
}

function sectorTags(map: GameMap, sectors: Sector[]) {
  const tags = compiledSectorTags(map);
  return sectors.map((sector) => tags.get(sector.id) ?? 0);
}

function liftLineTarget(
  map: GameMap,
  frontSector: Sector,
  backSector: Sector,
  settings: LineSettings | undefined,
) {
  if (backSector.lift?.trigger === "use") return backSector;
  if (
    frontSector.lift?.trigger === "use" &&
    settings?.front === frontSector.id
  ) {
    return frontSector;
  }
  if (getBlocksPlayer(map, settings)) return undefined;
  if (backSector.lift?.trigger === "walk") return backSector;
  if (frontSector.lift?.trigger === "walk") return frontSector;
  return undefined;
}

const liftControlSize = 32;
const liftControlGap = 64;
const liftControlStep = 48;

// Doom lifts lower to the lowest surrounding floor, so a lift whose Low height
// sits below every neighboring room joins a hidden off-map control sector.
function withLiftControls(
  built: ReturnType<typeof buildLevel>,
  map: GameMap,
  baseTags: number[],
) {
  const extra: { index: number; sector: Sector; low: number }[] = [];
  built.sectors.forEach((sector, index) => {
    const low = sector.lift?.low;
    if (low === undefined || low >= sector.floor) return;
    const lowest = liftLowestNeighbor(map, sector);
    if (lowest !== null && low >= lowest) return;
    extra.push({ index, sector, low });
  });
  if (extra.length === 0) return { ...built, tags: baseTags };
  const vertices = [...built.vertices];
  const sectors = [...built.sectors];
  const lines = [...built.lines];
  const tags = [...baseTags];
  const baseX =
    (vertices.length > 0
      ? Math.max(...vertices.map((vertex) => vertex.x))
      : 0) + liftControlGap;
  const baseY =
    vertices.length > 0 ? Math.min(...vertices.map((vertex) => vertex.y)) : 0;
  extra.forEach(({ index, sector, low }, at) => {
    const y = baseY + at * liftControlStep;
    const v0 = vertices.length;
    vertices.push(
      { x: baseX, y },
      { x: baseX, y: y + liftControlSize },
      { x: baseX + liftControlSize, y: y + liftControlSize },
      { x: baseX + liftControlSize, y },
    );
    const controlIndex = sectors.length;
    sectors.push({
      ...sector,
      id: `__lift-control-${at}`,
      name: `Lift control ${at}`,
      floor: low,
      ceiling: Math.max(low + 64, sector.ceiling),
      tag: undefined,
      door: undefined,
      lift: undefined,
      effect: undefined,
      rawEffect: undefined,
    });
    tags.push(0);
    const wall = `__lift-control-${at}`;
    lines.push(
      {
        start: v0,
        end: v0 + 1,
        frontSector: controlIndex,
        backSector: null,
        wall: `${wall}:0`,
        control: true,
      },
      {
        start: v0 + 1,
        end: v0 + 2,
        frontSector: controlIndex,
        backSector: null,
        wall: `${wall}:1`,
        control: true,
      },
      {
        start: v0 + 2,
        end: v0,
        frontSector: controlIndex,
        backSector: index,
        wall: `${wall}:2`,
        control: true,
      },
      {
        start: v0 + 2,
        end: v0 + 3,
        frontSector: index,
        backSector: null,
        wall: `${wall}:3`,
        control: true,
      },
      {
        start: v0 + 3,
        end: v0,
        frontSector: index,
        backSector: null,
        wall: `${wall}:4`,
        control: true,
      },
    );
  });
  return { vertices, sectors, lines, tags };
}

const lineBlocksEnemies = 0x0002;
const lineBlocksWalkers = 0x1000;
const lineBlocksPlayers = 0x2000;

const lineUpperUnpegged = 0x0008;

const lineSoundBlock = 0x0040;
const lineMapped = 0x0100;
const linePassUse = 0x0200;

function lineFlags(line: LineSettings | undefined) {
  return (
    (line?.blocksEnemies ? lineBlocksEnemies : 0) |
    (line?.blocksPlayers ? lineBlocksPlayers : 0) |
    (line?.blocksWalkers ? lineBlocksWalkers : 0) |
    (line?.upperFixed ? lineUpperUnpegged : 0) |
    (line?.lowerFixed ? lineLowerUnpegged : 0) |
    (line?.hidden ? lineHidden : 0) |
    (line?.secret ? lineSecret : 0) |
    (line?.soundBlock ? lineSoundBlock : 0) |
    (line?.mapped ? lineMapped : 0) |
    (line?.passUse ? linePassUse : 0)
  );
}

function writeBox(writer: LumpWriter, box: Box) {
  writer.int16(box.top).int16(box.bottom).int16(box.left).int16(box.right);
}

const mostEpisodeSlots = 36;

const latin1 = (text: string) =>
  Uint8Array.from(text, (c) => (c.charCodeAt(0) < 256 ? c.charCodeAt(0) : 63));

// A map named after its slot has no title of its own.
const slotNamed = /^(MAP\d\d|E\dM\d)$/i;

const slotField = /^(next|nextsecret|endgame|endpic|endbunny|endcast|episode)$/;

// A Doom 1 game ends an episode after its eighth map and sends the ninth back
// into it, so there every slot from the first map to the last names the slot
// after it, gaps included; a gap then plays the game's own level, as on Doom II.
function umapinfoLump(levels: EpisodeLevel[], game: GameInfo): Lump[] {
  const bySlot = new Map(levels.map((level) => [level.slot, level]));
  // An entry makes the engine look for the map after it, which the game's
  // last slot doesn't have, so that one ends the game instead.
  const lastInGame = engineSlot(indexSlot(slotCount(game)), game);
  const chained = levels
    .map((level) => level.slot)
    .filter((slot) => episodeSlot.test(slot));
  const slots: string[] = [];
  if (chained.length >= 2) {
    const last = defined(chained.at(-1));
    let slot = chained[0];
    while (slot !== last && slots.length < mostEpisodeSlots) {
      slots.push(slot);
      slot = slotAfter(slot);
    }
    slots.push(last);
  } else {
    slots.push(...levels.map((level) => level.slot));
  }
  const entries = slots.flatMap((slot) => {
    const level = bySlot.get(slot);
    // The engine's own next map after a ninth doesn't exist, so a ninth names
    // the next episode's first.
    const follows =
      slot !== lastInGame &&
      (slot.endsWith("M9") || (chained.length >= 2 && slot !== chained.at(-1)));
    const lines = [
      ...(slot === lastInGame && level ? ["endgame = true"] : []),
      ...(follows ? [`next = "${slotAfter(slot)}"`] : []),
      ...(level?.map.name && !slotNamed.test(level.map.name)
        ? [`levelname = ${quoted(level.map.name)}`]
        : []),
      ...(level?.par ? [`partime = ${level.par}`] : []),
      ...(level?.music ? [`music = "${level.music}"`] : []),
      ...(level?.sky ? [`skytexture = "${level.sky}"`] : []),
      ...(level?.intertext
        ? [
            `intertext = ${level.intertext
              .split(/\r?\n/)
              .map(quoted)
              .join(", ")}`,
          ]
        : []),
    ];
    const written = new Set(lines.map((line) => line.split(" ")[0]));
    for (const [key, value] of level?.map.graph?.info ?? []) {
      const field = key.toLowerCase();
      if (written.has(field) || slotField.test(field)) continue;
      if (umapinfoValue.test(value)) lines.push(`${key} = ${value}`);
    }
    return lines.length > 0
      ? [`MAP ${slot}\n{\n${lines.map((line) => `  ${line}`).join("\n")}\n}\n`]
      : [];
  });
  if (entries.length === 0) return [];
  return [{ name: "UMAPINFO", data: latin1(entries.join("\n")) }];
}

// A lump the build writes itself wins, and where two maps keep a lump of the
// same name, the first map's goes out.
function keptLumps(maps: GameMap[], written: Lump[]): Lump[] {
  const seen = new Set([
    "UMAPINFO",
    "COMPLVL",
    "DEHACKED",
    ...written.map((lump) => lump.name),
  ]);
  const lumps: Lump[] = [];
  for (const map of maps) {
    for (const lump of map.graph?.kept ?? []) {
      if (seen.has(lump.name)) continue;
      seen.add(lump.name);
      lumps.push({ name: lump.name, data: lumpData(lump) });
    }
  }
  return lumps;
}

function slotAfter(slot: string) {
  const [, episode, map] = defined(episodeSlot.exec(slot)).map(Number);
  return map < 9 ? `E${episode}M${map + 1}` : `E${episode + 1}M1`;
}

// UMAPINFO strings can't hold their own quote, and the engine's font and the
// reader take one byte per character.
function quoted(text: string) {
  return `"${text.replaceAll('"', "'").replaceAll("\\", "/")}"`;
}

// Woof reads the compatibility level from this lump when no flag names one.
function complevelLump(maps: GameMap[]): Lump {
  const level = maps.reduce<Complevel>(
    (highest, map) => higherLevel(highest, map.complevel ?? "vanilla"),
    "vanilla",
  );
  return {
    name: "COMPLVL",
    data: Uint8Array.from(level, (c) => c.charCodeAt(0)),
  };
}

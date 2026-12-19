import type { CheckedIssue } from "@/lib/map/checks";

import { orderedChanges } from "@/lib/map/hexen-actions";

import type { LeftOutFile } from "./conversion";
import type { ApproximateCount, ImportReport, LossItem } from "./decompile";

export type { LossItem };

export const maxLossItems = 100;

export interface LossRow {
  label: string;
  detail: string;
  // The objects it changes, when it changes objects the editor still has.
  items?: LossItem[];
}

export interface ConvertedMap {
  slot: string;
  report: ImportReport;
}

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

// Everything an import leaves out of the editor's copy or changes in it, so
// the person can keep the original for what can't come back.
export function importLosses(
  maps: ConvertedMap[],
  leftOut: LeftOutFile[],
  gameLabel: string,
  hasCustomThings: boolean,
): LossRow[] {
  return [
    ...settingsRow(
      maps.map(({ slot, report }) => ({ slot, fields: report.mapInfo })),
    ),
    ...otherLosses(maps, leftOut, gameLabel),
    ...modRow(
      hasCustomThings ? [] : leftOut.flatMap((file) => modOf(file) ?? []),
    ),
  ];
}

export interface ImportedFrom {
  file: string;
  slot: string;
  settings: [string, string][];
  losses: LossRow[];
  // Kept files' DEHACKED, sprites and sounds, as "file LUMP, LUMP".
  mod: string[];
}

export interface LevelSettings {
  par: number | null;
  music?: string;
  sky?: string;
}

export function importedFrom(
  file: string,
  map: ConvertedMap,
  leftOut: LeftOutFile[],
  gameLabel: string,
): ImportedFrom | null {
  const losses = otherLosses([map], leftOut, gameLabel);
  const mod = leftOut.flatMap((entry) => modOf(entry) ?? []);
  return losses.length > 0 || map.report.mapInfo.length > 0 || mod.length > 0
    ? { file, slot: map.slot, settings: map.report.mapInfo, losses, mod }
    : null;
}

// A setting the map has since been given again no longer counts as lost, and
// a patch goes out when any map in the build has a custom thing.
export function importedRows(
  { slot, settings, losses, mod }: ImportedFrom,
  level: LevelSettings,
  hasCustomThings: boolean,
): LossRow[] {
  const restored = (key: string, value: string) =>
    (key === "partime" && level.par === Number(value)) ||
    (key === "skytexture" &&
      level.sky?.toUpperCase() === value.toUpperCase()) ||
    (key === "music" && level.music?.toUpperCase() === value.toUpperCase());
  return [
    ...settingsRow([
      {
        slot,
        fields: settings.filter(([key, value]) => !restored(key, value)),
      },
    ]),
    ...losses,
    ...modRow(hasCustomThings ? [] : mod),
  ];
}

// Build checks warn about each loss, showing the first object it changed that
// the map still has.
export function lossIssues(
  file: string,
  rows: LossRow[],
  getHasTarget: (target: string) => boolean = () => true,
): CheckedIssue[] {
  return rows.map((row, index) => {
    const target = row.items?.find(
      (item) => item.target && getHasTarget(item.target),
    )?.target;
    return {
      id: `source-loss:${index}`,
      severity: "warning",
      message: `${row.label} from ${file} left out or changed`,
      detail: row.detail,
      ...(target ? { target } : {}),
    };
  });
}

export function importIssues(
  imported: ImportedFrom | undefined,
  level: LevelSettings,
  hasCustomThings: boolean,
  getHasTarget?: (target: string) => boolean,
): CheckedIssue[] {
  return imported
    ? lossIssues(
        imported.file,
        importedRows(imported, level, hasCustomThings),
        getHasTarget,
      )
    : [];
}

function modOf(file: LeftOutFile) {
  return file.mod ? `${file.file} ${file.mod.join(", ")}` : null;
}

function modRow(mod: string[]): LossRow[] {
  if (mod.length === 0) return [];
  const count = mod.reduce(
    (total, entry) => total + entry.split(", ").length,
    0,
  );
  return [
    {
      label: plural(count, "patch lump"),
      detail: `DEHACKED, sprites and sounds go out only with a map that has a custom thing: ${mod.join("; ")}.`,
    },
  ];
}

function settingsRow(maps: { slot: string; fields: [string, string][] }[]) {
  const listed = maps.filter((entry) => entry.fields.length > 0);
  if (listed.length === 0) return [];
  return [
    {
      label: plural(
        listed.reduce((total, entry) => total + entry.fields.length, 0),
        "map setting",
      ),
      detail: `From UMAPINFO or MAPINFO: ${listed
        .map(
          ({ slot, fields }) =>
            `${slot} ${fields.map(([key, value]) => `${key} ${value}`).join(", ")}`,
        )
        .join("; ")}.`,
    },
  ];
}

function otherLosses(
  maps: ConvertedMap[],
  leftOut: LeftOutFile[],
  gameLabel: string,
) {
  const reports = maps.map((entry) => entry.report);
  const itemsOf = (pick: (report: ImportReport) => LossItem[] | undefined) =>
    maps.flatMap(({ slot, report }) =>
      (pick(report) ?? []).map((item) =>
        maps.length > 1 ? { ...item, label: `${slot} ${item.label}` } : item,
      ),
    );
  const wallItems = itemsOf((report) => report.wallItems);
  const things = tally(reports.map((report) => report.droppedThings));
  const actions = tally(reports.map((report) => report.droppedActions));
  const textures = [
    ...new Set(reports.flatMap((report) => report.replacedTextures)),
  ];
  const rows: LossRow[] = [];
  const lumps = leftOut.flatMap((file) => file.lumps ?? []);
  const withLumps = leftOut.filter((file) => (file.lumps?.length ?? 0) > 0);
  if (lumps.length > 0) {
    rows.push({
      label: plural(lumps.length, "lump"),
      detail: `Music, text and other data the maps don't hold: ${withLumps
        .map((file) => `${file.file} ${file.lumps?.join(", ")}`)
        .join("; ")}.`,
    });
  }
  const replaced = leftOut.filter((file) => file.replaced);
  if (replaced.length > 0) {
    rows.push({
      label: plural(
        replaced.reduce(
          (total, file) => total + (file.replaced?.length ?? 0),
          0,
        ),
        "replaced map",
      ),
      detail: `A later file has its own, so these aren't read: ${replaced.map((file) => `${file.file} ${file.replaced?.join(", ")}`).join("; ")}.`,
    });
  }
  const files = leftOut.filter((file) => !file.lumps);
  if (files.length > 0) {
    rows.push({
      label: plural(files.length, "file"),
      detail: `Not a WAD, so not read: ${files.map((file) => file.file).join(", ")}.`,
    });
  }
  if (things.length > 0) {
    rows.push({
      label: plural(
        things.reduce((total, [, count]) => total + count, 0),
        "thing",
      ),
      detail: things.map(([name, count]) => `${name} ×${count}`).join(", "),
    });
  }
  if (actions.length > 0) {
    rows.push({
      label: plural(
        actions.reduce((total, [, count]) => total + count, 0),
        "line action",
      ),
      detail: actions.map(([name, count]) => `${name} ×${count}`).join(", "),
    });
  }
  const nearest = tallyApproximate(reports);
  if (nearest.length > 0) {
    rows.push({
      label: plural(
        nearest.reduce((total, [, { count }]) => total + count, 0),
        "approximate action",
      ),
      detail: `Doom has no exact match, so the closest one is used: ${nearest.map(([name, { count, changes }]) => `${name} ×${count} (${changes.join(", ")})`).join(", ")}.`,
    });
  }
  const fields = tally(reports.map((report) => report.droppedFields));
  if (fields.length > 0) {
    const namespaces = [
      ...new Set(
        reports.flatMap((report) =>
          report.namespace && Object.keys(report.droppedFields).length > 0
            ? report.namespace
            : [],
        ),
      ),
    ];
    rows.push({
      label: plural(
        fields.reduce((total, [, count]) => total + count, 0),
        "UDMF field",
      ),
      detail: `Not kept from the ${namespaces.join(" and ")} ${namespaces.length === 1 ? "namespace" : "namespaces"}: ${fields.map(([name, count]) => `${name} ×${count}`).join(", ")}.`,
    });
  }
  const rounded = sum(reports, (report) => report.roundedPoints);
  if (rounded > 0) {
    const shift = Math.max(...reports.map((report) => report.largestShift));
    const merged = sum(reports, (report) => report.mergedPoints);
    rows.push({
      label: plural(rounded, "position"),
      detail: `UDMF corners and things with fractions move to whole units, by up to ${formatUnits(shift)}.${merged > 0 ? ` ${plural(merged, "corner")} land${merged === 1 ? "s" : ""} on another and ${merged === 1 ? "becomes" : "become"} one.` : ""}`,
      ...withItems(itemsOf((report) => report.roundedItems)),
    });
  }
  if (textures.length > 0) {
    rows.push({
      label: plural(textures.length, "texture"),
      detail: `Not in ${gameLabel}, so replaced: ${textures.join(", ")}.`,
    });
  }
  const changed = tally(reports.map((report) => report.changedWalls));
  const removed = changed.filter(([change]) => change.endsWith(" → none"));
  const walls = changed.filter((entry) => !removed.includes(entry));
  const seeThrough = sum(reports, (report) => report.seeThroughWalls);
  if (seeThrough > 0 || removed.length > 0) {
    rows.push({
      label: plural(
        seeThrough || removed.reduce((total, [, count]) => total + count, 0),
        "see-through wall",
      ),
      detail: `Grates, fences and windows lose their middle texture${
        removed.length > 0
          ? `: ${removed.map(([change, count]) => `${change.replace(" → none", "")} ×${count}`).join(", ")}`
          : ""
      }.`,
      ...withItems(wallItems.filter(isRemoved)),
    });
  }
  if (walls.length > 0) {
    rows.push({
      label: plural(
        walls.reduce((total, [, count]) => total + count, 0),
        "wall texture",
      ),
      detail: `Changed when the rooms are rebuilt: ${walls.map(([change, count]) => `${change} ×${count}`).join(", ")}.`,
      ...withItems(
        wallItems
          .filter((item) => !isRemoved(item))
          .toSorted((a, b) => changeRank(walls, a) - changeRank(walls, b)),
      ),
    });
  }
  const effects = sum(reports, (report) => report.droppedEffects);
  if (effects > 0) {
    rows.push({
      label: plural(effects, "room effect"),
      detail: "Lighting and damage effects the editor doesn't have yet.",
    });
  }
  const tags = sum(reports, (report) => report.renumberedTags);
  if (tags > 0) {
    rows.push({
      label: plural(tags, "tag"),
      detail:
        "Over 32767, so given new numbers. The lines and rooms they link still match.",
    });
  }
  const heights = sum(reports, (report) => report.clampedHeights);
  if (heights > 0) {
    rows.push({
      label: plural(heights, "room height"),
      detail:
        "Outside −32767 to 32767, so held at the limit. A door near the top opens less.",
    });
  }
  const offsets = sum(reports, (report) => report.clampedOffsets);
  if (offsets > 0) {
    rows.push({
      label: plural(offsets, "texture offset"),
      detail: "At −32768, so moved to −32767.",
    });
  }
  const multiplayer = sum(reports, (report) => report.multiplayerThings);
  if (multiplayer > 0) {
    rows.push({
      label: plural(multiplayer, "thing on no difficulty"),
      detail: "Things set to appear on no difficulty never spawn.",
    });
  }
  const outside = sum(reports, (report) => report.outsideThings);
  if (outside > 0) {
    rows.push({
      label: plural(
        outside,
        "thing outside the rooms",
        "things outside the rooms",
      ),
      detail: "Usually kept out of sight for engine tricks.",
    });
  }
  const skipped = sum(reports, (report) => report.skippedSectors);
  if (skipped > 0) {
    rows.push({
      label: plural(skipped, "unclosed sector"),
      detail: "Their walls don't form a closed outline.",
    });
  }
  const broken = sum(reports, (report) => report.brokenRecords ?? 0);
  if (broken > 0) {
    rows.push({
      label: plural(broken, "broken record"),
      detail:
        "Lines without a side and sides without a sector are left out once the map changes.",
    });
  }
  const plainDoors = sum(reports, (report) => report.plainDoors);
  if (plainDoors > 0) {
    rows.push({
      label: plural(plainDoors, "door"),
      detail:
        "Doors that touch another door, or that were cut around a pillar, stay open as doorways.",
    });
  }
  return rows;
}

function isRemoved(item: LossItem) {
  return item.label.includes(" → no texture ");
}

function changeRank(changes: [string, number][], item: LossItem) {
  const rank = changes.findIndex(([change]) =>
    ` ${item.label}`.includes(` ${change} at `),
  );
  return rank < 0 ? changes.length : rank;
}

function withItems(items: LossItem[]) {
  return items.length > 0 ? { items } : {};
}

function formatUnits(units: number) {
  const rounded = Math.round(units * 100) / 100;
  return `${rounded} ${rounded === 1 ? "unit" : "units"}`;
}

function tally(entries: Record<string, number>[]) {
  const total = new Map<string, number>();
  for (const entry of entries) {
    for (const [label, count] of Object.entries(entry)) {
      total.set(label, (total.get(label) ?? 0) + count);
    }
  }
  return [...total].toSorted((a, b) => b[1] - a[1]);
}

function tallyApproximate(reports: ImportReport[]) {
  const total = new Map<string, ApproximateCount>();
  for (const report of reports) {
    for (const [name, { count, changes }] of Object.entries(
      report.nearestActions,
    )) {
      const counted = total.get(name);
      total.set(name, {
        count: (counted?.count ?? 0) + count,
        changes: orderedChanges([...(counted?.changes ?? []), ...changes]),
      });
    }
  }
  return [...total].toSorted((a, b) => b[1].count - a[1].count);
}

function sum(reports: ImportReport[], pick: (report: ImportReport) => number) {
  return reports.reduce((total, report) => total + pick(report), 0);
}

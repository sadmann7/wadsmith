import * as React from "react";

import type { GameInfo } from "@/lib/engine/game";
import type { LevelDetails } from "@/lib/episodes/episode-data";
import type { GraphImport } from "@/lib/graph/import";
import type { GameMap } from "@/lib/map/types";
import type { LeftOutFile } from "@/lib/wad/conversion";
import type { ImportReport } from "@/lib/wad/decompile";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@/components/ui/segmented-control";
import { graphLeftOut } from "@/lib/graph/import";
import { getUsesCustomThings } from "@/lib/wad/custom-things";
import {
  type ImportedFrom,
  importedFrom,
  importLosses,
} from "@/lib/wad/import-losses";

import { LossList } from "./loss-list";

export interface ImportedMap {
  slot: string;
  map: GameMap;
  report: ImportReport;
  // Null when the map is too big to keep its linedefs and sectors.
  graph: GraphImport | null;
  // Why it can't come in as rooms, when it can't. Its map and report are
  // then the graph's.
  roomsProblem?: string;
}

type Model = "rooms" | "graph";

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

interface WadImportDialogProps {
  fileName: string;
  maps: ImportedMap[];
  leftOut: LeftOutFile[];
  slots: string[];
  game: GameInfo;
  onImport: (
    picked: {
      map: GameMap;
      slot: string;
      imported: ImportedFrom | null;
      level: LevelDetails;
    }[],
  ) => void;
  onClose: () => void;
}

export function WadImportDialog({
  fileName,
  maps,
  leftOut,
  slots,
  game,
  onImport,
  onClose,
}: WadImportDialogProps) {
  const [model, setModel] = React.useState<Model>("graph");
  const available = (mode: Model) =>
    maps.filter((entry) =>
      mode === "graph" ? entry.graph !== null : !entry.roomsProblem,
    );
  const [picked, setPicked] = React.useState(() =>
    available(model)
      .slice(0, slots.length)
      .map((entry) => entry.slot),
  );
  const shown = (entry: ImportedMap) =>
    model === "graph" && entry.graph ? entry.graph : entry;
  const chosen = available(model).filter((entry) =>
    picked.includes(entry.slot),
  );
  const left =
    model === "graph"
      ? graphLeftOut(
          leftOut,
          chosen.flatMap((entry) => entry.graph ?? []),
        )
      : leftOut;
  const rows = importLosses(
    chosen.map(shown),
    left,
    game.label,
    getUsesCustomThings(chosen.map((entry) => shown(entry).map)),
  );
  const split = chosen.reduce(
    (total, entry) => total + entry.report.splitSectors,
    0,
  );
  const targets = slotTargets(
    chosen.map((entry) => entry.slot),
    slots,
    model === "graph",
  );
  const changeModel = (next: Model) => {
    setModel(next);
    setPicked((current) => {
      const allowed = available(next).map((entry) => entry.slot);
      const kept = current.filter((slot) => allowed.includes(slot));
      return kept.length > 0 ? kept : allowed.slice(0, slots.length);
    });
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="w-[600px]">
        <DialogHeader>
          <div className="flex min-w-0 items-baseline gap-2.5">
            <DialogTitle>Import maps</DialogTitle>
            <DialogDescription>
              {fileName} · {plural(maps.length, "map")}
            </DialogDescription>
          </div>
          <DialogCloseButton />
        </DialogHeader>
        <div className="relative grid min-h-0 gap-5 overflow-y-auto p-5">
          <section aria-labelledby="import-model" className="grid gap-2">
            <h3
              id="import-model"
              className="m-0 font-mono text-xs font-normal text-muted-foreground"
            >
              KEEP AS
            </h3>
            <SegmentedControl
              aria-labelledby="import-model"
              className="w-full [&>button]:flex-1"
              value={model}
              onValueChange={(next) => changeModel(next as Model)}
            >
              <SegmentedControlItem value="rooms">Rooms</SegmentedControlItem>
              <SegmentedControlItem value="graph">
                Linedefs and sectors
              </SegmentedControlItem>
            </SegmentedControl>
            <p className="m-0 text-sm text-muted-foreground">
              {model === "graph"
                ? "Each map keeps every line, side, sector and thing, and builds as its WAD had it. Room edits change only what they reach."
                : "Each map becomes rooms that the room tools can change. Some lines and textures change on the way."}
            </p>
          </section>
          <section aria-label="Maps to import" className="grid gap-2">
            <h3 className="m-0 flex justify-between font-mono text-xs font-normal text-muted-foreground">
              <span>MAPS</span>
              <span>
                {picked.length} of {plural(slots.length, "free slot")}
              </span>
            </h3>
            <ul className="m-0 grid list-none gap-1.5 p-0">
              {maps.map((entry) => {
                const isAvailable = available(model).includes(entry);
                const on = isAvailable && picked.includes(entry.slot);
                const full = !on && picked.length >= slots.length;
                const { map, report } = shown(entry);
                const graph = model === "graph" ? entry.graph : null;
                return (
                  <li key={entry.slot}>
                    <label className="grid cursor-pointer grid-cols-[16px_48px_minmax(0,1fr)_auto] items-center gap-2.5 text-sm has-[[data-disabled]]:cursor-default has-[[data-disabled]]:opacity-50">
                      <Checkbox
                        checked={on}
                        disabled={!isAvailable || full}
                        onCheckedChange={(checked) =>
                          setPicked((current) =>
                            checked
                              ? maps
                                  .map((item) => item.slot)
                                  .filter(
                                    (slot) =>
                                      current.includes(slot) ||
                                      slot === entry.slot,
                                  )
                              : current.filter((slot) => slot !== entry.slot),
                          )
                        }
                      />
                      <span className="font-mono text-xs text-muted-foreground">
                        {entry.slot}
                      </span>
                      <span className="min-w-0 truncate text-muted-foreground">
                        {!isAvailable
                          ? model === "graph"
                            ? "Too big to keep its linedefs and sectors"
                            : entry.roomsProblem
                          : graph
                            ? `${plural(Object.keys(graph.map.graph?.lines ?? {}).length, "line")} · ${plural(Object.keys(graph.map.graph?.sectors ?? {}).length, "sector")} · ${plural(map.things.length, "thing")}`
                            : `${plural(report.rooms, "room")} · ${plural(map.things.length, "thing")}`}
                        {isAvailable && report.namespace
                          ? ` · UDMF, ${report.namespace}`
                          : ""}
                      </span>
                      <span className="font-mono text-xs text-muted-foreground">
                        {on ? `→ ${targets.get(entry.slot)}` : ""}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </section>
          <LossList
            title="Left out or changed"
            note={`The editor's copy can't bring these back, and ${fileName} itself isn't changed. Keep it.`}
            rows={rows}
          />
        </div>
        <DialogFooter className="justify-between">
          <p className="min-w-0 text-muted-foreground">
            {model === "graph"
              ? "Nothing is rebuilt as rooms."
              : split > 0
                ? `${plural(split, "sector")} made of separate areas become several rooms.`
                : "Each sector becomes a room."}
          </p>
          <Button
            variant="primary"
            className="shrink-0"
            disabled={chosen.length === 0}
            onClick={() =>
              onImport(
                chosen.map((entry) => ({
                  map: shown(entry).map,
                  slot: targets.get(entry.slot) ?? entry.slot,
                  imported: importedFrom(
                    fileName,
                    shown(entry),
                    left,
                    game.label,
                  ),
                  level: model === "graph" ? (entry.graph?.level ?? {}) : {},
                })),
              )
            }
          >
            Import {chosen.length > 1 ? plural(chosen.length, "map") : "map"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// Maps that keep their linedefs and sectors keep their own slot when it's
// free, since the settings they came with may name the maps around them.
function slotTargets(
  chosen: string[],
  slots: string[],
  isKeepingSlots: boolean,
) {
  const targets = new Map<string, string>();
  const free = [...slots];
  if (isKeepingSlots) {
    for (const slot of chosen) {
      const at = free.indexOf(slot);
      if (at < 0) continue;
      targets.set(slot, slot);
      free.splice(at, 1);
    }
  }
  for (const slot of chosen) {
    if (targets.has(slot)) continue;
    const next = free.shift();
    if (next) targets.set(slot, next);
  }
  return targets;
}

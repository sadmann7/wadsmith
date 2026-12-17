import * as React from "react";

import type { GameInfo } from "@/lib/engine/game";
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
  type ImportedFrom,
  importedFrom,
  importLosses,
} from "@/lib/wad/import-losses";

import { LossList } from "./loss-list";

export interface ImportedMap {
  slot: string;
  map: GameMap;
  report: ImportReport;
}

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

interface WadImportDialogProps {
  fileName: string;
  maps: ImportedMap[];
  // What the files leave out when only these maps are built.
  leftOutFor: (maps: GameMap[]) => LeftOutFile[];
  slots: string[];
  game: GameInfo;
  onImport: (
    picked: { map: GameMap; slot: string; imported: ImportedFrom | null }[],
  ) => void;
  onClose: () => void;
}

export function WadImportDialog({
  fileName,
  maps,
  leftOutFor,
  slots,
  game,
  onImport,
  onClose,
}: WadImportDialogProps) {
  const [picked, setPicked] = React.useState(() =>
    maps.slice(0, slots.length).map((entry) => entry.slot),
  );
  const chosen = maps.filter((entry) => picked.includes(entry.slot));
  const rows = importLosses(
    chosen,
    leftOutFor(chosen.map((entry) => entry.map)),
    game.label,
  );
  const split = chosen.reduce(
    (total, entry) => total + entry.report.splitSectors,
    0,
  );
  const target = (entry: ImportedMap) => slots[chosen.indexOf(entry)];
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
          <section aria-label="Maps to import" className="grid gap-2">
            <h3 className="m-0 flex justify-between font-mono text-xs font-normal text-muted-foreground">
              <span>MAPS</span>
              <span>
                {picked.length} of {plural(slots.length, "free slot")}
              </span>
            </h3>
            <ul className="m-0 grid list-none gap-1.5 p-0">
              {maps.map((entry) => {
                const on = picked.includes(entry.slot);
                const full = !on && picked.length >= slots.length;
                return (
                  <li key={entry.slot}>
                    <label className="grid cursor-pointer grid-cols-[16px_48px_minmax(0,1fr)_auto] items-center gap-2.5 text-sm has-[[data-disabled]]:cursor-default has-[[data-disabled]]:opacity-50">
                      <Checkbox
                        checked={on}
                        disabled={full}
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
                        {plural(entry.report.rooms, "room")} ·{" "}
                        {plural(entry.map.things.length, "thing")}
                        {entry.report.namespace
                          ? ` · UDMF, ${entry.report.namespace}`
                          : ""}
                      </span>
                      <span className="font-mono text-xs text-muted-foreground">
                        {on ? `→ ${target(entry)}` : ""}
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
            {split > 0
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
                  map: entry.map,
                  slot: target(entry),
                  imported: importedFrom(
                    fileName,
                    entry,
                    leftOutFor([entry.map]),
                    game.label,
                  ),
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

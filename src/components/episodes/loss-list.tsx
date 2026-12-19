import { ChevronDown } from "lucide-react";
import * as React from "react";

import type { Dependency } from "@/lib/episodes/dependencies";
import type { EpisodeMap } from "@/lib/episodes/episode-data";

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { getUsesCustomThings } from "@/lib/wad/custom-things";
import {
  importedRows,
  type LossItem,
  type LossRow,
} from "@/lib/wad/import-losses";

interface LossListProps {
  title: string;
  note?: string;
  rows: LossRow[];
  action?: React.ReactNode;
  getCanShow?: (item: LossItem) => boolean;
  onShow?: (item: LossItem) => void;
}

export function LossList({
  title,
  note,
  rows,
  action,
  getCanShow,
  onShow,
}: LossListProps) {
  if (rows.length === 0) return null;
  return (
    <section aria-label={title} className="grid gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="m-0 font-mono text-xs font-normal text-muted-foreground uppercase">
          {title}
        </h3>
        {action}
      </div>
      {note ? (
        <p className="m-0 text-sm text-muted-foreground">{note}</p>
      ) : null}
      <dl className="m-0 grid gap-2">
        {rows.map((row, index) => (
          <div
            key={index}
            className="grid gap-0.5 text-sm sm:grid-cols-[140px_minmax(0,1fr)] sm:gap-3"
          >
            <dt className="text-foreground">{row.label}</dt>
            <dd className="m-0 grid min-w-0 gap-1 text-muted-foreground">
              <span>{row.detail}</span>
              {row.items?.length ? (
                <LossItems
                  label={row.label}
                  items={row.items}
                  getCanShow={getCanShow}
                  onShow={onShow}
                />
              ) : null}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function dependencyRows(dependencies: Dependency[]): LossRow[] {
  return dependencies.map((dependency) => ({
    label: dependency.file,
    detail: `${
      dependency.kind === "patch"
        ? `DEHACKED patch${dependency.names.length > 0 ? `, numbering ${dependency.names.join(", ")}` : ""}`
        : `${dependency.names.length === 1 ? "Texture" : "Textures"} ${dependency.names.join(", ")}`
    } · used by ${dependency.slots.join(", ")}`,
  }));
}

export function importedNote(file: string) {
  return `Lost when it was imported from ${file}, so the WAD built from it doesn't have them either.`;
}

interface ImportedLossesProps {
  maps: EpisodeMap[];
  onOpenMap?: (entry: EpisodeMap) => void;
}

export function ImportedLosses({ maps, onOpenMap }: ImportedLossesProps) {
  const hasCustomThings = getUsesCustomThings(maps.map((entry) => entry.map));
  return maps.map((entry) =>
    entry.imported ? (
      <LossList
        key={entry.id}
        title={`Not in the WAD: ${entry.slot}`}
        note={importedNote(entry.imported.file)}
        rows={importedRows(entry.imported, entry, hasCustomThings)}
        action={
          onOpenMap ? (
            <button
              type="button"
              className="border-0 bg-transparent p-0 text-sm text-muted-foreground hover:text-foreground"
              aria-label={`Open ${entry.slot}`}
              onClick={() => onOpenMap(entry)}
            >
              Open
            </button>
          ) : null
        }
      />
    ) : null,
  );
}

interface LossItemsProps {
  label: string;
  items: LossItem[];
  getCanShow?: (item: LossItem) => boolean;
  onShow?: (item: LossItem) => void;
}

function LossItems({ label, items, getCanShow, onShow }: LossItemsProps) {
  return (
    <Collapsible>
      <CollapsibleTrigger className="font-mono text-xs text-muted-foreground hover:text-foreground">
        <ChevronDown
          size={12}
          strokeWidth={2.25}
          aria-hidden="true"
          className="transition-transform duration-150 group-data-closed/collapsible:-rotate-90 motion-reduce:transition-none"
        />
        {items.length < (Number.parseInt(label, 10) || 0)
          ? `First ${items.length}`
          : `Each of the ${items.length}`}
        <span className="sr-only">: {label}</span>
      </CollapsibleTrigger>
      <CollapsibleContent className="data-closed:hidden">
        <ul className="m-0 mt-1 grid max-h-48 list-none gap-1 overflow-y-auto p-0.5 pr-1">
          {items.map((item, index) => (
            <li
              key={index}
              className="flex items-baseline justify-between gap-2 font-mono text-xs"
            >
              <span className="min-w-0 wrap-break-word">
                {item.label.replaceAll(", ", ",\u00a0")}
              </span>
              {onShow && item.target && (getCanShow?.(item) ?? true) ? (
                <button
                  type="button"
                  className="shrink-0 border-0 bg-transparent p-0 font-sans text-sm text-muted-foreground hover:text-foreground"
                  aria-label={`Show ${item.label}`}
                  onClick={() => onShow(item)}
                >
                  Show
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  );
}

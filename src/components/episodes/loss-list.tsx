import type { Dependency } from "@/lib/episodes/dependencies";
import type { EpisodeMap } from "@/lib/episodes/episode-data";

import { getUsesCustomThings } from "@/lib/wad/custom-things";
import { importedRows, type LossRow } from "@/lib/wad/import-losses";

interface LossListProps {
  title: string;
  note?: string;
  rows: LossRow[];
}

export function LossList({ title, note, rows }: LossListProps) {
  if (rows.length === 0) return null;
  return (
    <section aria-label={title} className="grid gap-2">
      <h3 className="m-0 font-mono text-xs font-normal text-muted-foreground uppercase">
        {title}
      </h3>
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
            <dd className="m-0 text-muted-foreground">{row.detail}</dd>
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
}

export function ImportedLosses({ maps }: ImportedLossesProps) {
  const hasCustomThings = getUsesCustomThings(maps.map((entry) => entry.map));
  return maps.map((entry) =>
    entry.imported ? (
      <LossList
        key={entry.id}
        title={`Not in the WAD: ${entry.slot}`}
        note={importedNote(entry.imported.file)}
        rows={importedRows(entry.imported, entry, hasCustomThings)}
      />
    ) : null,
  );
}

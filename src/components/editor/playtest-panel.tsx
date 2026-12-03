import { Ellipsis, StickyNote } from "lucide-react";
import * as React from "react";

import type { MapNote } from "@/lib/map/types";

import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogBackdrop,
  DialogCloseButton,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { Switch } from "@/components/ui/switch";
import { playerColor } from "@/lib/engine/player-colors";
import {
  formatTics,
  killersOf,
  percentOf,
  runSummary,
  type SavedPlaytest,
  suggestedPar,
  ticsPerSecond,
} from "@/lib/map/playtest";

import { InspectorSection } from "./inspector-section";

interface PlaytestPanelProps {
  saved: SavedPlaytest | null;
  notes: readonly MapNote[];
  shown: boolean;
  par: number | null;
  onShownChange: (shown: boolean) => void;
  onParChange: (par: number) => void;
  onClear: () => void;
  onShowNote: (note: MapNote) => void;
  onDeleteNote: (note: MapNote) => void;
}

export function PlaytestPanel({
  saved,
  notes,
  shown,
  par,
  onShownChange,
  onParChange,
  onClear,
  onShowNote,
  onDeleteNote,
}: PlaytestPanelProps) {
  const [isReadingNotes, setIsReadingNotes] = React.useState(false);
  const run = saved?.run ?? null;
  const hasMenu = saved !== null || notes.length > 0;
  return (
    <InspectorSection
      title="Last playtest"
      detail={
        run
          ? new Date(run.at).toLocaleTimeString([], {
              hour: "numeric",
              minute: "2-digit",
            })
          : undefined
      }
      actions={
        hasMenu ? (
          <Menu
            onAction={(action) => {
              if (action === "notes") setIsReadingNotes(true);
              else if (action === "clear") onClear();
            }}
          >
            <MenuTrigger
              className={buttonVariants({
                variant: "ghost",
                size: "icon",
                className: "-my-1 -mr-1.5 size-6 min-h-0 shrink-0",
              })}
              aria-label="Playtest actions"
            >
              <Ellipsis size={14} aria-hidden="true" />
            </MenuTrigger>
            <MenuContent align="end">
              <MenuItem value="notes" disabled={notes.length === 0}>
                Playtest notes
                <span className="ml-auto pl-4 font-mono text-xs text-muted-foreground">
                  {notes.length}
                </span>
              </MenuItem>
              <MenuItem value="clear" disabled={!saved}>
                Clear playtest
              </MenuItem>
            </MenuContent>
          </Menu>
        ) : null
      }
    >
      {saved ? (
        <PlaytestResult
          saved={saved}
          shown={shown}
          par={par}
          onShownChange={onShownChange}
          onParChange={onParChange}
        />
      ) : (
        <p className="m-0 text-muted-foreground">
          Play the map to see how long it takes, what you found and where you
          went.
        </p>
      )}
      {isReadingNotes ? (
        <NotesDialog
          notes={notes}
          onShow={(note) => {
            setIsReadingNotes(false);
            onShowNote(note);
          }}
          onDelete={onDeleteNote}
          onClose={() => setIsReadingNotes(false)}
        />
      ) : null}
    </InspectorSection>
  );
}

interface PlaytestResultProps {
  saved: SavedPlaytest;
  shown: boolean;
  par: number | null;
  onShownChange: (shown: boolean) => void;
  onParChange: (par: number) => void;
}

function PlaytestResult({
  saved,
  shown,
  par,
  onShownChange,
  onParChange,
}: PlaytestResultProps) {
  const { run, best } = saved;
  const { result } = run;
  const { deaths, damage, pickups } = runSummary(run);
  const suggested = best === null ? null : suggestedPar(best);
  const rows = [
    ["Time to exit", result ? formatTics(result.tics) : "Didn't reach it"],
    ...(result
      ? [
          ["Kills", share(result.kills, result.totalKills)],
          ["Secrets", share(result.secrets, result.totalSecrets)],
          ...(result.totalItems
            ? [["Items", share(result.items, result.totalItems)]]
            : []),
        ]
      : []),
    ["Deaths", String(deaths)],
    ...(deaths > 0
      ? [
          [
            "Killed by",
            killersOf(run)
              .map(({ name, count }) =>
                count > 1 ? `${name} ×${count}` : name,
              )
              .join(", "),
          ],
        ]
      : []),
    ["Damage taken", String(damage)],
    ["Pickups", String(pickups)],
  ];
  return (
    <>
      <dl className="m-0 grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1.5">
        {rows.map(([label, value]) => (
          <React.Fragment key={label}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="m-0 text-right font-mono text-xs leading-5">
              {value}
            </dd>
          </React.Fragment>
        ))}
      </dl>
      {run.cheated ? (
        <p className="m-0 text-muted-foreground">
          Played with cheats, so it sets no best time.
        </p>
      ) : null}
      {run.players.length > 1 ? (
        <ul className="m-0 flex list-none flex-wrap gap-x-3 gap-y-1 p-0">
          {run.players.map((player) => (
            <li key={player} className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className={`size-2 rounded-full ${playerColor(player).dot}`}
              />
              Player {player + 1}
            </li>
          ))}
        </ul>
      ) : null}
      {suggested === null ? null : (
        <p className="m-0 flex min-h-7 items-center justify-between gap-2">
          <span>
            Suggested par{" "}
            <span className="font-mono">
              {formatTics(suggested * ticsPerSecond)}
            </span>
          </span>
          {suggested === par ? null : (
            <Button onClick={() => onParChange(suggested)}>Use as par</Button>
          )}
        </p>
      )}
      <label className="flex items-center justify-between gap-2">
        Show on the map
        <Switch checked={shown} onCheckedChange={onShownChange} />
      </label>
    </>
  );
}

interface NotesDialogProps {
  notes: readonly MapNote[];
  onShow: (note: MapNote) => void;
  onDelete: (note: MapNote) => void;
  onClose: () => void;
}

function NotesDialog({ notes, onShow, onDelete, onClose }: NotesDialogProps) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogBackdrop />
      <DialogContent className="w-[440px]">
        <DialogHeader>
          <DialogTitle>Playtest notes</DialogTitle>
          <DialogCloseButton />
        </DialogHeader>
        {notes.length === 0 ? (
          <p className="m-0 p-5 text-muted-foreground">No notes left.</p>
        ) : (
          <ul className="m-0 grid max-h-[60vh] list-none gap-3 overflow-y-auto p-5">
            {notes.map((note) => (
              <li
                key={note.id}
                className="grid grid-cols-[14px_minmax(0,1fr)_auto_auto] gap-2"
              >
                <StickyNote
                  size={14}
                  className="mt-0.5 text-map-note"
                  aria-hidden="true"
                />
                <span className="min-w-0 wrap-break-word">
                  {note.text}
                  {note.tic === undefined ? null : (
                    <span
                      className="ml-1.5 font-mono text-xs text-muted-foreground"
                      title="How far into the playtest it was left"
                    >
                      {formatTics(note.tic)}
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  className="self-start border-0 bg-transparent p-0 text-muted-foreground hover:text-foreground"
                  aria-label={`Show note: ${note.text}`}
                  onClick={() => onShow(note)}
                >
                  Show
                </button>
                <button
                  type="button"
                  className="self-start border-0 bg-transparent p-0 text-muted-foreground hover:text-destructive"
                  aria-label={`Delete note: ${note.text}`}
                  onClick={() => onDelete(note)}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

function share(count: number, total: number) {
  const percent = percentOf(count, total);
  return percent === null ? "None" : `${count}/${total} · ${percent}%`;
}

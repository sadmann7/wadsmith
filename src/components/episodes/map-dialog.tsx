import * as React from "react";

import type { Complevel } from "@/lib/map/types";

import { MapOutline } from "@/components/map-outline";
import { MapPlan } from "@/components/map-plan";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBackdrop,
  DialogCloseButton,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldItem, FieldLabel, Label } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectCheck,
  SelectContent,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { balancedColumns } from "@/lib/balanced-columns";
import { engineSlot, type GameInfo, slotCount } from "@/lib/engine/game";
import {
  type EpisodeMap,
  formatPar,
  freeSlots,
  mapName,
  type MapTemplate,
  maxNameLength,
  parsePar,
  templates,
} from "@/lib/episodes/episode-data";
import { type FeaturedMap, featuredMaps } from "@/lib/map/featured";

export interface MapDetails {
  name: string;
  slot: string;
  description: string;
  par: number | null;
  music?: string;
  sky?: string;
  intertext?: string;
  complevel: Complevel;
  template: MapTemplate;
  featured: FeaturedMap | null;
}

interface MapDialogProps {
  maps: EpisodeMap[];
  entry?: EpisodeMap;
  game: GameInfo;
  onSubmit: (details: MapDetails) => Promise<string | null>;
  onClose: () => void;
}

export function MapDialog({
  maps,
  entry,
  game,
  onSubmit,
  onClose,
}: MapDialogProps) {
  const slots = freeSlots(maps, entry?.slot, game);
  const [name, setName] = React.useState(entry ? mapName(entry) : "");
  const [slot, setSlot] = React.useState(entry?.slot ?? slots[0]);
  const [par, setPar] = React.useState(formatPar(entry?.par ?? null));
  const [template, setTemplate] = React.useState<MapTemplate>("room");
  const [source, setSource] = React.useState<"template" | "featured">(
    "template",
  );
  const [featured, setFeatured] = React.useState<FeaturedMap>(featuredMaps[0]);
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const parValue = parsePar(par);
  const canSubmit =
    Boolean(slot) &&
    name.trim().length > 0 &&
    parValue !== undefined &&
    !saving;
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    setSaving(true);
    const problem = await onSubmit({
      name: name.trim(),
      slot,
      description: entry?.description ?? "",
      par: parValue,
      music: entry?.music,
      sky: entry?.sky,
      intertext: entry?.intertext,
      complevel: entry?.map.complevel ?? "vanilla",
      template,
      featured: source === "featured" ? featured : null,
    });
    setSaving(false);
    setError(problem);
    if (!problem) onClose();
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogBackdrop />
      <DialogContent className="w-[600px]">
        <form
          onSubmit={(event) => void submit(event)}
          className="flex min-h-0 flex-col"
        >
          <DialogHeader>
            <DialogTitle>{entry ? "Map settings" : "New map"}</DialogTitle>
            <DialogCloseButton />
          </DialogHeader>
          <div className="relative grid min-h-0 gap-5 overflow-y-auto p-5">
            <div
              className={
                entry ? "grid" : "grid grid-cols-[minmax(0,1fr)_120px] gap-3"
              }
            >
              <Field>
                <FieldLabel>Name</FieldLabel>
                <Input
                  maxLength={maxNameLength}
                  value={name}
                  onValueChange={setName}
                />
              </Field>
              {entry ? null : (
                <Select
                  value={slot}
                  items={slots.map((item) => ({
                    value: item,
                    label: engineSlot(item, game),
                  }))}
                  onValueChange={(next) => {
                    if (next) setSlot(next);
                  }}
                >
                  <FieldItem>
                    <SelectLabel>Slot</SelectLabel>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                  </FieldItem>
                  <SelectContent>
                    {slots.map((item) => (
                      <SelectItem key={item} value={item}>
                        {engineSlot(item, game)}
                        <SelectCheck />
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
            {entry ? (
              <p className="m-0 text-muted-foreground">
                The slot, par time, sky, music and the rest are in the map's
                panel in the editor, when nothing is selected.
              </p>
            ) : (
              <fieldset className="m-0 grid gap-1.5 border-0 p-0">
                <div className="mb-1.5 flex items-center justify-between gap-3">
                  <legend className="p-0 text-sm text-muted-foreground">
                    Start from
                  </legend>
                  <div
                    role="group"
                    aria-label="Start from"
                    className="flex rounded-[3px] border border-input p-0.5"
                  >
                    {(
                      [
                        ["template", "Template"],
                        ["featured", "Featured map"],
                      ] as const
                    ).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={source === value}
                        className="rounded-[2px] border-0 bg-transparent px-2.5 py-1 text-sm text-muted-foreground aria-pressed:bg-muted aria-pressed:text-foreground aria-pressed:ring-1 aria-pressed:ring-input aria-pressed:ring-inset"
                        onClick={() => {
                          setSource(value);
                          if (value === "featured" && !name.trim()) {
                            setName(featured.title);
                            setPar(formatPar(featured.par));
                          }
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                {source === "template" ? (
                  <div className="grid grid-cols-4 gap-2.5">
                    {templates.map((item) => (
                      <button
                        key={item.value}
                        type="button"
                        aria-pressed={template === item.value}
                        className="grid gap-1.5 rounded-[3px] border border-input bg-transparent p-2 text-muted-foreground aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-foreground"
                        onClick={() => setTemplate(item.value)}
                      >
                        <MapOutline
                          map={item.map}
                          className="h-20 w-full bg-background"
                          solidColor="var(--color-muted-foreground)"
                        />
                        {item.label}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div
                    className="grid gap-2.5"
                    style={{
                      gridTemplateColumns: `repeat(${balancedColumns(featuredMaps.length, 4)}, minmax(0, 1fr))`,
                    }}
                  >
                    {featuredMaps.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={featured.id === item.id}
                        className="grid gap-1.5 rounded-[3px] border border-input bg-transparent p-2 text-left text-muted-foreground aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-foreground"
                        onClick={() => {
                          if (!name.trim() || name === featured.title) {
                            setName(item.title);
                          }
                          setPar(formatPar(item.par));
                          setFeatured(item);
                        }}
                      >
                        <MapPlan
                          map={item.map}
                          className="h-20 w-full bg-background"
                        />
                        {item.title}
                      </button>
                    ))}
                  </div>
                )}
                {source === "featured" ? (
                  <p className="m-0 mt-1 text-sm text-muted-foreground">
                    You get your own copy in this episode. The featured map
                    stays as it is.
                  </p>
                ) : null}
              </fieldset>
            )}
            <div className="grid grid-cols-2 gap-3">
              <FieldItem>
                <Label>Format</Label>
                <span>{game.episodes > 0 ? "Doom" : "Doom II"}</span>
              </FieldItem>
              <FieldItem>
                <Label>Game</Label>
                <span>{game.label}</span>
              </FieldItem>
            </div>
          </div>
          <DialogFooter className="justify-end">
            {error || !slot ? (
              <p role="alert" className="m-0 mr-auto min-w-0 text-destructive">
                {error ?? `All ${slotCount(game)} map slots are in use.`}
              </p>
            ) : null}
            <Button onClick={onClose}>Cancel</Button>
            <Button
              variant="primary"
              type="submit"

              disabled={!canSubmit}
            >
              {entry ? "Save" : "Create map"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

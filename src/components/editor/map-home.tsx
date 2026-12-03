import { ChevronDown, Ellipsis } from "lucide-react";
import * as React from "react";

import type { Complevel, GameMap, ThingSkill } from "@/lib/map/types";
import type { CustomThings } from "@/lib/wad/custom-things";

import { buttonVariants } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Field, FieldItem, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import {
  Select,
  SelectCheck,
  SelectContent,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useIwad } from "@/hooks/use-iwad";
import { useSectionOpen } from "@/hooks/use-section-open";
import { engineSlot, type GameInfo } from "@/lib/engine/game";
import { texturesOf } from "@/lib/engine/iwad";
import {
  formatPar,
  maxDescriptionLength,
  maxIntertextLength,
  parsePar,
} from "@/lib/episodes/episode-data";
import { allSkills, mapBalance, skillLabels } from "@/lib/map/balance";
import { thingCatalog } from "@/lib/map/catalog";
import { complevelLabels, complevels } from "@/lib/map/complevel";
import { readWadAssets } from "@/lib/wad/assets";
import { readLumps } from "@/lib/wad/inspect";

import { InspectorSection } from "./inspector-section";

interface MapHeaderProps {
  name: string;
  map: GameMap;
  onRename: () => void;
  onShare?: () => void;
  onPublish?: () => void;
}

export function MapHeader({
  name,
  map,
  onRename,
  onShare,
  onPublish,
}: MapHeaderProps) {
  const rooms = map.sectors.length;
  const things = map.things.length;
  return (
    <header className="selection-header">
      <div className="min-w-0 flex-1">
        <h2>{name}</h2>
        <p>
          Map · {rooms} {rooms === 1 ? "room" : "rooms"} · {things}{" "}
          {things === 1 ? "thing" : "things"}
        </p>
      </div>
      <Menu
        onAction={(action) => {
          if (action === "rename") onRename();
          else if (action === "share") onShare?.();
          else if (action === "publish") onPublish?.();
        }}
      >
        <MenuTrigger
          className={buttonVariants({
            variant: "ghost",
            size: "icon",
            className: "shrink-0",
          })}
          aria-label={`Actions for ${name}`}
        >
          <Ellipsis size={16} aria-hidden="true" />
        </MenuTrigger>
        <MenuContent align="end">
          <MenuItem value="rename">Rename…</MenuItem>
          {onShare ? <MenuItem value="share">Share…</MenuItem> : null}
          {onPublish ? <MenuItem value="publish">Publish…</MenuItem> : null}
        </MenuContent>
      </Menu>
    </header>
  );
}

export interface MapSettings {
  slot: string;
  par: number | null;
  sky?: string;
  music?: string;
  description: string;
  intertext?: string;
}

interface MapSettingsSectionProps {
  settings: MapSettings;
  slots: readonly string[];
  game: GameInfo;
  complevel: Complevel;
  onChange: (patch: Partial<MapSettings>) => Promise<string | null>;
  onComplevelChange: (complevel: Complevel) => void;
}

export function MapSettingsSection({
  settings,
  slots,
  game,
  complevel,
  onChange,
  onComplevelChange,
}: MapSettingsSectionProps) {
  const [problem, setProblem] = React.useState<string | null>(null);
  const [isMoreOpen, setIsMoreOpen] = useSectionOpen("map-more", false);
  const iwad = useIwad();
  const lumps = React.useMemo(
    () =>
      iwad
        ? readLumps({ name: iwad.game.file, data: iwad.data }).map(
            (lump) => lump.name,
          )
        : [],
    [iwad],
  );
  const musicNames = [
    ...new Set(lumps.filter((name) => name.startsWith("D_"))),
  ].toSorted();
  const skyNames = React.useMemo(
    () =>
      iwad
        ? readWadAssets(
            iwad.data,
            texturesOf(iwad).resources,
          ).names.textures.filter((name) => name.startsWith("SKY"))
        : [],
    [iwad],
  );
  const change = (patch: Partial<MapSettings>) =>
    void onChange(patch).then(setProblem);
  const slotItems = slots.map((slot) => ({
    value: slot,
    label: engineSlot(slot, game),
  }));
  return (
    <InspectorSection title="Map" detail={complevelLabels[complevel]}>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-x-2 gap-y-2.5 [&>*]:min-w-0">
        <Select
          value={settings.slot}
          items={slotItems}
          onValueChange={(slot) => {
            if (slot && slot !== settings.slot) change({ slot });
          }}
        >
          <FieldItem>
            <SelectLabel>Slot</SelectLabel>
            <SelectTrigger className="w-full min-w-0 font-mono">
              <SelectValue />
            </SelectTrigger>
          </FieldItem>
          <SelectContent>
            {slotItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
                <SelectCheck />
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <ParField
          par={settings.par}
          onChange={(par) => {
            if (par !== settings.par) change({ par });
          }}
        />
        <LumpChoice
          label="Sky"
          value={settings.sky ?? ""}
          names={skyNames}
          isLoaded={iwad !== null}
          onChange={(sky) => change({ sky: sky || undefined })}
        />
        <LumpChoice
          label="Music"
          value={settings.music ?? ""}
          names={musicNames}
          isLoaded={iwad !== null}
          onChange={(music) => change({ music: music || undefined })}
        />
      </div>
      {problem ? (
        <p role="alert" className="m-0 text-destructive">
          {problem}
        </p>
      ) : null}
      <Collapsible open={isMoreOpen} onOpenChange={setIsMoreOpen}>
        <CollapsibleTrigger className="text-muted-foreground hover:text-foreground">
          <ChevronDown
            size={12}
            aria-hidden="true"
            className="transition-transform duration-150 group-data-closed/collapsible:-rotate-90 motion-reduce:transition-none"
          />
          Compatibility, description, text after the map
        </CollapsibleTrigger>
        <CollapsibleContent
          keepMounted
          className="grid gap-2.5 pt-2.5 data-closed:hidden"
        >
          <Select
            value={complevel}
            items={complevels.map((value) => ({
              value,
              label: complevelLabels[value],
            }))}
            onValueChange={(next) => {
              if (next && next !== complevel) onComplevelChange(next);
            }}
          >
            <FieldItem>
              <SelectLabel>Compatibility</SelectLabel>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <p className="m-0 text-xs text-muted-foreground">
                The engine the map is made for. Raw specials and flags past this
                level fail the map's checks.
              </p>
            </FieldItem>
            <SelectContent>
              {complevels.map((value) => (
                <SelectItem key={value} value={value}>
                  {complevelLabels[value]}
                  <SelectCheck />
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <TextSetting
            label="Description"
            value={settings.description}
            maxLength={maxDescriptionLength}
            onChange={(description) => change({ description })}
          />
          <TextSetting
            label="Text after the map"
            value={settings.intertext ?? ""}
            maxLength={maxIntertextLength}
            placeholder="Shown over the intermission before the next map."
            isMultiline
            onChange={(intertext) =>
              change({ intertext: intertext || undefined })
            }
          />
        </CollapsibleContent>
      </Collapsible>
    </InspectorSection>
  );
}

interface ParFieldProps {
  par: number | null;
  onChange: (par: number | null) => void;
}

function ParField({ par, onChange }: ParFieldProps) {
  const [text, setText] = React.useState(formatPar(par));
  const [shownPar, setShownPar] = React.useState(par);
  if (par !== shownPar) {
    setShownPar(par);
    setText(formatPar(par));
  }
  const parsed = parsePar(text);
  const commit = () => {
    if (parsed === undefined) setText(formatPar(par));
    else onChange(parsed);
  };
  return (
    <Field>
      <FieldLabel>Par time</FieldLabel>
      <Input
        className="font-mono placeholder:font-sans"
        aria-invalid={parsed === undefined}
        placeholder="None"
        value={text}
        onValueChange={setText}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") commit();
          if (event.key === "Escape") setText(formatPar(par));
        }}
      />
    </Field>
  );
}

interface TextSettingProps {
  label: string;
  value: string;
  maxLength: number;
  placeholder?: string;
  isMultiline?: boolean;
  onChange: (value: string) => void;
}

function TextSetting({
  label,
  value,
  maxLength,
  placeholder,
  isMultiline,
  onChange,
}: TextSettingProps) {
  const [text, setText] = React.useState(value);
  const [shownValue, setShownValue] = React.useState(value);
  if (value !== shownValue) {
    setShownValue(value);
    setText(value);
  }
  const commit = () => {
    const next = text.trim();
    if (next !== value) onChange(next);
  };
  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      {isMultiline ? (
        <textarea
          className="min-h-[72px] w-full min-w-0 resize-y rounded-[3px] border border-input bg-input/30 px-2 py-1 shadow-xs placeholder:text-muted-foreground"
          maxLength={maxLength}
          placeholder={placeholder}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onBlur={commit}
        />
      ) : (
        <Input
          maxLength={maxLength}
          placeholder={placeholder}
          value={text}
          onValueChange={setText}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") commit();
          }}
        />
      )}
    </Field>
  );
}

// The game's own choice, which UMAPINFO leaves alone.
const gamesOwn = "default";

interface LumpChoiceProps {
  label: string;
  value: string;
  names: readonly string[];
  isLoaded: boolean;
  onChange: (value: string) => void;
}

function LumpChoice({
  label,
  value,
  names,
  isLoaded,
  onChange,
}: LumpChoiceProps) {
  const items = [
    { value: gamesOwn, label: "Game's own" },
    ...(value && !names.includes(value)
      ? [{ value, label: isLoaded ? `${value} (not in this game)` : value }]
      : []),
    ...names.map((name) => ({ value: name, label: name })),
  ];
  return (
    <Select
      value={value || gamesOwn}
      items={items}
      onValueChange={(next) => {
        if (next) onChange(next === gamesOwn ? "" : next);
      }}
    >
      <FieldItem>
        <SelectLabel>{label}</SelectLabel>
        <SelectTrigger
          className={value ? "w-full min-w-0 font-mono" : "w-full min-w-0"}
        >
          <SelectValue />
        </SelectTrigger>
      </FieldItem>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
            <SelectCheck />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const balanceRows = [
  { key: "enemies", label: "Enemies", color: "bg-thing-enemy" },
  { key: "health", label: "Health", color: "bg-thing-health" },
  { key: "ammo", label: "Ammo", color: "bg-thing-item" },
  { key: "keys", label: "Keys", color: "bg-thing-start" },
] as const;

interface SkillBalanceSectionProps {
  map: GameMap;
  custom: CustomThings;
}

export function SkillBalanceSection({ map, custom }: SkillBalanceSectionProps) {
  const balances = allSkills.map((skill: ThingSkill) => ({
    skill,
    balance: mapBalance(map, skill, custom),
  }));
  const placed = map.things.filter(
    (thing) => thingCatalog[thing.kind].category !== "start",
  ).length;
  return (
    <InspectorSection title="Things by skill" detail={`${placed} placed`}>
      <table className="w-full border-collapse tabular-nums">
        <caption className="sr-only">Things on each skill level</caption>
        <thead>
          <tr className="text-xs text-muted-foreground">
            <td />
            {balances.map(({ skill }) => (
              <th
                key={skill}
                scope="col"
                className="w-14 pb-1 text-right font-normal"
              >
                {skillLabels[skill]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {balanceRows.map((row) => (
            <tr key={row.key}>
              <th scope="row" className="py-1 text-left font-normal">
                <span className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={`size-2 shrink-0 rounded-full ${row.color}`}
                  />
                  {row.label}
                </span>
              </th>
              {balances.map(({ skill, balance }) => (
                <td key={skill} className="py-1 text-right font-mono text-xs">
                  {balance[row.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </InspectorSection>
  );
}

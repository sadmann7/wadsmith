import { CircleDot, Search, TriangleAlert, X } from "lucide-react";
import * as React from "react";

import type { CustomThing } from "@/lib/map/dehacked";
import type { GameMap, ThingKind, ThingSkill } from "@/lib/map/types";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { KbdText } from "@/components/ui/kbd";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@/components/ui/segmented-control";
import { toggleVariants } from "@/components/ui/toggle";
import {
  Tooltip,
  TooltipContent,
  TooltipShortcut,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { thingIcons } from "@/lib/editor/thing-icons";
import { mapBalance, skillLabels } from "@/lib/map/balance";
import { thingCatalog, thingKinds } from "@/lib/map/catalog";
import { rankByQuery } from "@/lib/search";
import { type CustomThings } from "@/lib/wad/custom-things";

import { InspectorSection } from "./inspector-section";
import { ThingGrid, ThingTile } from "./thing-grid";

export type ThingTab = "enemy" | "item" | "key" | "decor" | "custom";

export interface ThingPick {
  kind: ThingKind;
  type?: number;
}

interface ThingLibraryProps extends Omit<
  React.ComponentProps<"section">,
  "children"
> {
  map: GameMap;
  picked: ThingPick | null;
  kinds?: readonly ThingKind[];
  // The things the added DEHACKED patches number.
  custom?: CustomThings;
  query: string;
  tab: ThingTab;
  searchRef?: React.Ref<HTMLInputElement>;
  onPick: (pick: ThingPick | null) => void;
  onQueryChange: (query: string) => void;
  onTabChange: (tab: ThingTab) => void;
  onClose: (reason: "escape" | "button") => void;
}

export function ThingLibrary({
  map,
  picked,
  kinds = thingKinds,
  custom = noCustomThings,
  query,
  tab,
  searchRef,
  onPick,
  onQueryChange,
  onTabChange,
  onClose,
  onKeyDown,
  ...props
}: ThingLibraryProps) {
  const titleId = React.useId();
  return (
    <section
      aria-labelledby={titleId}
      {...props}
      onKeyDown={(event) => {
        onKeyDown?.(event);
        if (
          event.key !== "Escape" ||
          event.defaultPrevented ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey ||
          (event.target as Element).getAttribute("aria-expanded") === "true"
        ) {
          return;
        }
        event.preventDefault();
        onClose("escape");
      }}
    >
      <header className="selection-header">
        <div className="min-w-0 flex-1">
          <h2 id={titleId}>Things</h2>
          <p>Pick one, then click a floor</p>
        </div>
        <Button
          size="icon"
          aria-label="Close things"
          onClick={() => onClose("button")}
        >
          <X size={14} aria-hidden="true" />
        </Button>
      </header>
      <div className="thing-panel-body">
        <PlaceThings
          picked={picked}
          kinds={kinds}
          custom={custom}
          query={query}
          tab={tab}
          searchRef={searchRef}
          onPick={onPick}
          onQueryChange={onQueryChange}
          onTabChange={onTabChange}
        />
        <BalancePanel map={map} custom={custom} />
      </div>
    </section>
  );
}

interface ThingLibraryHandleProps {
  panelId: string;
  shortcut?: string;
  onOpen: () => void;
}

export function ThingLibraryHandle({
  panelId,
  shortcut,
  onOpen,
}: ThingLibraryHandleProps) {
  return (
    <Tooltip type="label" shortcut={shortcut || undefined}>
      <TooltipTrigger
        className={toggleVariants({
          variant: "floating",
          size: "float-top",
          className: "thing-panel-handle",
        })}
        aria-label="Show things"
        aria-expanded={false}
        aria-controls={panelId}
        data-agent-hidden
        data-map-control
        onClick={onOpen}
      >
        <CircleDot size={16} aria-hidden="true" />
        <span>Things</span>
      </TooltipTrigger>
      <TooltipContent side="right">
        Show things
        {shortcut ? (
          <TooltipShortcut>
            <KbdText keys={shortcut} />
          </TooltipShortcut>
        ) : null}
      </TooltipContent>
    </Tooltip>
  );
}

export function defaultThingTab(
  map: GameMap,
  picked: ThingPick | null,
): ThingTab {
  if (picked?.kind === "custom") return "custom";
  if (picked) return tabOf(picked.kind);
  return map.things.some((thing) => thing.kind === "player")
    ? "enemy"
    : tabOf("player");
}

const noCustomThings: CustomThings = new Map();
const customColors: Record<CustomThing["category"], string> = {
  enemy: "var(--color-thing-enemy)",
  item: "var(--color-thing-item)",
  decor: "var(--color-thing-decor)",
};
const customTab = { value: "custom" as const, label: "Custom" };
const thingTabs: { value: ThingTab; label: string }[] = [
  { value: "enemy", label: "Enemies" },
  { value: "item", label: "Items" },
  { value: "key", label: "Keys" },
  { value: "decor", label: "Decor" },
];

export interface ThingEntry {
  key: string;
  pick: ThingPick;
  label: string;
  tab: ThingTab;
  icon: (typeof thingIcons)[ThingKind]["icon"];
  color: string;
}

interface PlaceThingsProps {
  picked: ThingPick | null;
  kinds: readonly ThingKind[];
  custom: CustomThings;
  query: string;
  tab: ThingTab;
  searchRef?: React.Ref<HTMLInputElement>;
  onPick: (pick: ThingPick | null) => void;
  onQueryChange: (query: string) => void;
  onTabChange: (tab: ThingTab) => void;
}

function PlaceThings({
  picked,
  kinds,
  custom,
  query,
  tab,
  searchRef,
  onPick,
  onQueryChange,
  onTabChange,
}: PlaceThingsProps) {
  const entries = thingEntries(kinds, custom);
  const tabs = custom.size > 0 ? [...thingTabs, customTab] : thingTabs;
  const pickedKey = picked ? pickKey(picked) : null;
  const shownTab = tab === "custom" && custom.size === 0 ? "enemy" : tab;
  const shown = query.trim()
    ? rankByQuery(entries, query, (entry) => [
        entry.label,
        tabs.find((item) => item.value === entry.tab)?.label ?? "",
      ])
    : entries.filter((entry) => entry.tab === shownTab);
  return (
    <section className="inspector-section" aria-label="Place a thing">
      <InputGroup className="h-8">
        <InputGroupAddon>
          <Search size={14} aria-hidden="true" />
        </InputGroupAddon>
        <InputGroupInput
          ref={searchRef}
          aria-label="Search things"
          placeholder="Search things"
          value={query}
          onValueChange={onQueryChange}
        />
      </InputGroup>
      <SegmentedControl
        aria-label="Thing type"
        className="w-full [&>button]:flex-1 [&>button]:px-1"
        value={shownTab}
        onValueChange={(next) => onTabChange(next as ThingTab)}
      >
        {tabs.map(({ value, label }) => (
          <SegmentedControlItem key={value} value={value}>
            {label}
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
      {shown.length > 0 ? (
        <ThingGrid
          aria-label="Things"
          className="grid grid-cols-3 gap-1.5"
          value={pickedKey}
          onPick={(key) => {
            const entry = shown.find((item) => item.key === key);
            if (entry) onPick(key === pickedKey ? null : entry.pick);
          }}
        >
          {shown.map((entry) => {
            const { icon: Icon, color } = entry;
            const active = entry.key === pickedKey;
            return (
              <ThingTile
                key={entry.key}
                value={entry.key}
                title={entry.label}
                className="grid h-[58px] min-w-0 content-center justify-items-center gap-1 rounded-[2px] border-0 bg-muted px-1 text-xs text-muted-foreground hover:text-foreground aria-selected:bg-primary/15 aria-selected:text-foreground"
              >
                <Icon
                  size={18}
                  style={{ color: active ? "var(--color-primary)" : color }}
                  aria-hidden="true"
                />
                <span className="w-full truncate text-center">
                  {entry.label}
                </span>
              </ThingTile>
            );
          })}
        </ThingGrid>
      ) : (
        <p className="text-muted-foreground">No things match.</p>
      )}
    </section>
  );
}

export function thingEntries(
  kinds: readonly ThingKind[],
  custom: CustomThings,
): ThingEntry[] {
  return [
    ...kinds.map((kind) => ({
      key: kind,
      pick: { kind },
      label: thingCatalog[kind].label,
      tab: tabOf(kind),
      ...thingIcons[kind],
    })),
    ...[...custom.values()]
      .toSorted((a, b) => a.type - b.type)
      .map((thing) => ({
        key: pickKey({ kind: "custom", type: thing.type }),
        pick: { kind: "custom" as const, type: thing.type },
        label: thing.name,
        tab: "custom" as const,
        icon: thingIcons.custom.icon,
        color: customColors[thing.category],
      })),
  ];
}

export function thingGroups(entries: readonly ThingEntry[]) {
  return [...thingTabs, customTab].flatMap(({ value, label }) => {
    const items = entries.filter((entry) => entry.tab === value);
    return items.length > 0 ? [{ value, label, entries: items }] : [];
  });
}

export function withRecentThing(recent: readonly ThingPick[], pick: ThingPick) {
  return [
    pick,
    ...recent.filter((item) => pickKey(item) !== pickKey(pick)),
  ].slice(0, recentThingCount);
}

const recentThingCount = 6;

export function pickKey(pick: ThingPick) {
  return pick.kind === "custom" ? `custom:${pick.type}` : pick.kind;
}

function tabOf(kind: ThingKind): ThingTab {
  const { category } = thingCatalog[kind];
  return category === "start" ? "item" : category;
}

// Playtests launch the engine on skill 3.
const playtestSkill: ThingSkill = "medium";

interface BalancePanelProps {
  map: GameMap;
  custom: CustomThings;
}

function BalancePanel({ map, custom }: BalancePanelProps) {
  const balance = mapBalance(map, playtestSkill, custom);
  const { enemies, health, ammo, keys, keysMissing, healthShort, ammoShort } =
    balance;
  const advice = [
    ammoShort > 0 ? `about ${ammoShort} more ammo` : null,
    healthShort > 0 ? `about ${healthShort} more health` : null,
    keysMissing > 0
      ? `${keysMissing} missing ${keysMissing === 1 ? "key" : "keys"}`
      : null,
  ].filter(Boolean);
  return (
    <InspectorSection title="Balance" detail={skillLabels[playtestSkill]}>
      <Meter
        label="Enemies"
        value={enemies}
        fill={enemies > 0 ? 1 : 0}
        color="var(--color-thing-enemy)"
      />
      <Meter
        label="Health pickups"
        value={health}
        fill={health / (health + healthShort || 1)}
        color="var(--color-thing-health)"
      />
      <Meter
        label="Ammo pickups"
        value={ammo}
        fill={ammo / (ammo + ammoShort || 1)}
        color="var(--color-thing-item)"
      />
      <Meter
        label="Keys"
        value={keys}
        fill={keys / (keys + keysMissing || 1)}
        color="var(--color-key-yellow)"
      />
      {advice.length > 0 ? (
        <p className="flex gap-2">
          <TriangleAlert
            size={14}
            className="mt-0.5 shrink-0 text-warning"
            aria-hidden="true"
          />
          Add {advice.join(", ")}.
        </p>
      ) : null}
    </InspectorSection>
  );
}

interface MeterProps {
  label: string;
  value: number;
  fill: number;
  color: string;
}

function Meter({ label, value, fill, color }: MeterProps) {
  return (
    <div className="grid gap-1">
      <div className="flex justify-between">
        <Label>{label}</Label>
        <span className="font-mono text-xs">{value}</span>
      </div>
      <div className="h-1 bg-muted">
        <div
          className="h-full"
          style={{ width: `${Math.min(1, fill) * 100}%`, background: color }}
        />
      </div>
    </div>
  );
}

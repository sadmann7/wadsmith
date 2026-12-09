import * as React from "react";

import type { GameMap, LineActionKind } from "@/lib/map/types";
import type { SceneAssets } from "@/lib/wad/assets";
import type { CustomThings } from "@/lib/wad/custom-things";

import { Button } from "@/components/ui/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
  ComboboxTrigger,
} from "@/components/ui/combobox";
import {
  Dialog,
  DialogCloseButton,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FieldItem } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ceilingTextures,
  floorTextures,
  thingCatalog,
  thingKinds,
  wallTextures,
} from "@/lib/map/catalog";
import { lineActionGroups, lineActionKinds } from "@/lib/map/lines";
import {
  canReplaceFound,
  countReplace,
  type FindChoice,
  findChoices,
  findKeys,
  type FindKind,
  type ReplaceCount,
  type ReplaceKind,
} from "@/lib/map/similar";
import { rankByQuery } from "@/lib/search";

import { TextureSwatch } from "./surface-panel";

const kinds: { value: FindKind; label: string }[] = [
  { value: "wall", label: "Wall texture" },
  { value: "floor", label: "Floor texture" },
  { value: "ceiling", label: "Ceiling texture" },
  { value: "tag", label: "Tag" },
  { value: "action", label: "Line action" },
  { value: "thing", label: "Thing type" },
];

interface FindDialogProps {
  map: GameMap;
  assets: SceneAssets;
  custom: CustomThings;
  onSelect: (kind: FindKind, keys: string[], value: string) => void;
  onReplace: (kind: ReplaceKind, from: string, to: string) => void;
  onClose: () => void;
}

export function FindDialog({
  map,
  assets,
  custom,
  onSelect,
  onReplace,
  onClose,
}: FindDialogProps) {
  const [kind, setKind] = React.useState<FindKind>("wall");
  const findInput = React.useRef<HTMLInputElement>(null);
  const choices = React.useMemo(
    () => findChoices(map, kind, custom),
    [map, kind, custom],
  );
  const [picked, setPicked] = React.useState<string | null>(null);
  const [replacement, setReplacement] = React.useState("");
  const value =
    picked && choices.some((choice) => choice.value === picked)
      ? picked
      : (choices[0]?.value ?? null);
  const count = choices.find((choice) => choice.value === value)?.count ?? 0;
  const replaceable = value !== null && canReplaceFound(kind, value);
  const replaceKind = replaceable ? (kind as ReplaceKind) : null;
  const matched = React.useMemo(
    () => (replaceKind && value ? countReplace(map, replaceKind, value) : null),
    [map, replaceKind, value],
  );
  const preview = React.useMemo(
    () =>
      replaceKind && value && replacement
        ? countReplace(map, replaceKind, value, replacement)
        : null,
    [map, replaceKind, value, replacement],
  );
  const canApplyReplace =
    Boolean(replaceKind && value && replacement && replacement !== value) &&
    (preview?.surfaces ?? 0) > 0;
  const thingOptions = React.useMemo(() => {
    const builtIn = thingKinds
      .filter((item) => thingCatalog[item].category !== "start")
      .map((item) => ({ value: item, label: thingCatalog[item].label }));
    const customItems = [...custom.values()].map((item) => ({
      value: `custom:${item.type}`,
      label: item.name,
    }));
    return [...builtIn, ...customItems].toSorted((a, b) =>
      a.label.localeCompare(b.label, undefined, { numeric: true }),
    );
  }, [custom]);

  const applySelect = () => {
    if (!value) return;
    onSelect(kind, findKeys(map, kind, value), value);
    onClose();
  };

  const applyReplace = () => {
    if (!replaceKind || !value || !canApplyReplace) return;
    onReplace(replaceKind, value, replacement);
    onClose();
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        initialFocus={() => findInput.current}
        className="w-[420px]"
      >
        <DialogHeader>
          <DialogTitle>Find and replace</DialogTitle>
          <DialogCloseButton />
        </DialogHeader>
        <form
          className="contents"
          onSubmit={(event) => {
            event.preventDefault();
            if (canApplyReplace) applyReplace();
            else applySelect();
          }}
        >
          <div className="grid gap-4 p-5">
            <Picker
              label="Look for"
              value={kind}
              items={kinds}
              onChange={(next) => {
                setKind(next as FindKind);
                setPicked(null);
                setReplacement("");
              }}
            />
            {value ? (
              <>
                <FindValueField
                  kind={kind}
                  value={value}
                  choices={choices}
                  assets={assets}
                  inputRef={findInput}
                  onChange={(next) => {
                    setPicked(next);
                    if (next === replacement) setReplacement("");
                  }}
                />
                {replaceable ? (
                  <ReplaceValueField
                    kind={kind as ReplaceKind}
                    value={replacement}
                    assets={assets}
                    thingOptions={thingOptions}
                    onChange={setReplacement}
                  />
                ) : kind === "thing" ? (
                  <p className="m-0 text-sm text-muted-foreground">
                    Player starts can&apos;t be replaced.
                  </p>
                ) : kind === "action" ? (
                  <p className="m-0 text-sm text-muted-foreground">
                    Door switches are edited from the switch itself.
                  </p>
                ) : null}
                <p
                  className="m-0 text-sm text-muted-foreground"
                  role="status"
                  aria-live="polite"
                >
                  {summaryText({
                    kind,
                    count,
                    matched,
                    preview: canApplyReplace ? preview : null,
                    sameAsSource: Boolean(replacement && replacement === value),
                  })}
                </p>
              </>
            ) : (
              <p className="m-0 text-sm text-muted-foreground">
                The map has none of these.
              </p>
            )}
          </div>
          <DialogFooter className="justify-end">
            <Button type="button" onClick={onClose}>
              Cancel
            </Button>
            {canApplyReplace ? (
              <>
                <Button type="button" disabled={!value} onClick={applySelect}>
                  {`Select ${count}`}
                </Button>
                <Button variant="primary" type="submit">
                  {`Replace ${preview?.surfaces ?? 0}`}
                </Button>
              </>
            ) : (
              <>
                <Button variant="primary" type="submit" disabled={!value}>
                  {value ? `Select ${count}` : "Select"}
                </Button>
                {replaceable ? (
                  <Button type="button" disabled>
                    Replace
                  </Button>
                ) : null}
              </>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface FindValueFieldProps {
  kind: FindKind;
  value: string;
  choices: FindChoice[];
  assets: SceneAssets;
  inputRef?: React.Ref<HTMLInputElement>;
  onChange: (value: string) => void;
}

function FindValueField({
  kind,
  value,
  choices,
  assets,
  inputRef,
  onChange,
}: FindValueFieldProps) {
  if (kind === "wall" || kind === "floor" || kind === "ceiling") {
    return (
      <SearchCombobox
        key={`find:${kind}`}
        label="Find"
        value={value}
        items={choices.map((choice) => ({
          value: choice.value,
          label: choice.label,
          detail: String(choice.count),
        }))}
        picture={kind === "wall" ? assets.texture : assets.flat}
        assets={assets}
        mono
        inputRef={inputRef}
        onChange={onChange}
      />
    );
  }
  if (kind === "thing") {
    return (
      <SearchCombobox
        key="find:thing"
        label="Find"
        value={value}
        items={choices.map((choice) => ({
          value: choice.value,
          label: choice.label,
          detail: String(choice.count),
        }))}
        inputRef={inputRef}
        onChange={onChange}
      />
    );
  }
  return (
    <Picker
      label="Find"
      value={value}
      items={choices.map((choice) => ({
        value: choice.value,
        label: `${choice.label} · ${choice.count}`,
      }))}
      onChange={onChange}
    />
  );
}

interface ReplaceValueFieldProps {
  kind: ReplaceKind;
  value: string;
  assets: SceneAssets;
  thingOptions: { value: string; label: string }[];
  onChange: (value: string) => void;
}

function ReplaceValueField({
  kind,
  value,
  assets,
  thingOptions,
  onChange,
}: ReplaceValueFieldProps) {
  if (kind === "wall" || kind === "floor" || kind === "ceiling") {
    const common =
      kind === "wall"
        ? wallTextures
        : kind === "floor"
          ? floorTextures
          : ceilingTextures;
    const all = kind === "wall" ? assets.names.textures : assets.names.flats;
    return (
      <TextureReplaceCombobox
        key={`replace:${kind}`}
        label="Replace with"
        value={value}
        common={common}
        all={all}
        picture={kind === "wall" ? assets.texture : assets.flat}
        assets={assets}
        onChange={onChange}
      />
    );
  }
  if (kind === "thing") {
    return (
      <SearchCombobox
        key="replace:thing"
        label="Replace with"
        value={value}
        placeholder="Choose a thing type…"
        items={thingOptions}
        onChange={onChange}
      />
    );
  }
  return (
    <ActionPicker label="Replace with" value={value} onChange={onChange} />
  );
}

interface SearchOption {
  value: string;
  label: string;
  detail?: string;
}

interface SearchComboboxProps {
  label: string;
  value: string;
  placeholder?: string;
  items: SearchOption[];
  picture?: SceneAssets["texture"];
  assets?: SceneAssets;
  mono?: boolean;
  inputRef?: React.Ref<HTMLInputElement>;
  onChange: (value: string) => void;
}

function SearchCombobox({
  label,
  value,
  placeholder,
  items,
  picture,
  assets,
  mono,
  inputRef,
  onChange,
}: SearchComboboxProps) {
  const currentLabel =
    items.find((item) => item.value === value)?.label ?? value;
  const [query, setQuery] = React.useState(currentLabel);
  const [shownValue, setShownValue] = React.useState(value);
  if (value !== shownValue) {
    setShownValue(value);
    setQuery(currentLabel);
  }
  const isSearching = query.trim() !== "" && query !== currentLabel;
  const shown = isSearching
    ? rankByQuery(items, query, (item) => [item.label, item.value])
    : items;

  return (
    <Combobox
      value={value}
      query={query}
      filter={false}
      autoHighlight
      onQueryChange={(next) => {
        setQuery(next);
        if (next === "" && placeholder) onChange("");
      }}
      onValueChange={(next) => {
        if (typeof next !== "string" || !next) return;
        onChange(next);
        const pickedLabel =
          items.find((item) => item.value === next)?.label ?? next;
        setQuery(pickedLabel);
      }}
      onOpenChange={(open) => {
        if (!open) setQuery(currentLabel);
      }}
    >
      <FieldItem>
        <ComboboxLabel>{label}</ComboboxLabel>
        <div className="relative">
          <ComboboxInput
            ref={inputRef}
            spellCheck={false}
            placeholder={placeholder}
            className={
              mono
                ? "font-mono uppercase placeholder:font-sans placeholder:normal-case"
                : undefined
            }
            onFocus={(event) => event.currentTarget.select()}
            onBlur={(event) => {
              const next = event.relatedTarget;
              if (
                !(next instanceof Element && next.closest('[role="listbox"]'))
              ) {
                setQuery(currentLabel);
              }
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && shown.length === 0) {
                setQuery(currentLabel);
              }
            }}
          />
          <ComboboxTrigger aria-label={`Show ${label.toLowerCase()} options`} />
        </div>
      </FieldItem>
      <ComboboxContent>
        <ComboboxEmpty>No matches.</ComboboxEmpty>
        <ComboboxList>
          {shown.map((item) => (
            <ComboboxItem
              key={item.value}
              value={item.value}
              label={item.label}
            >
              {picture && assets ? (
                <TextureSwatch
                  name={item.value}
                  picture={picture(item.value)}
                  assets={assets}
                  className="size-6 shrink-0 rounded-xs [image-rendering:pixelated]"
                />
              ) : null}
              <span className="truncate">
                <span className={mono ? "font-mono" : undefined}>
                  {item.label}
                </span>
                {item.detail ? (
                  <span className="text-muted-foreground tabular-nums">
                    {" "}
                    · {item.detail}
                  </span>
                ) : null}
              </span>
            </ComboboxItem>
          ))}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

interface TextureReplaceComboboxProps {
  label: string;
  value: string;
  common: readonly string[];
  all: readonly string[];
  picture: SceneAssets["texture"];
  assets: SceneAssets;
  onChange: (value: string) => void;
}

const comboboxLimit = 60;

function TextureReplaceCombobox({
  label,
  value,
  common,
  all,
  picture,
  assets,
  onChange,
}: TextureReplaceComboboxProps) {
  const [query, setQuery] = React.useState(value);
  const [shownValue, setShownValue] = React.useState(value);
  if (value !== shownValue) {
    setShownValue(value);
    setQuery(value);
  }
  const isSearching = query.trim() !== "" && query !== value;
  const shown = isSearching
    ? rankByQuery(all, query, (name) => [name]).slice(0, comboboxLimit)
    : common;
  return (
    <Combobox
      value={value}
      query={query}
      filter={false}
      autoHighlight
      onQueryChange={(next) => {
        setQuery(next);
        if (next === "") onChange("");
      }}
      onValueChange={(next) => {
        if (typeof next !== "string" || !next) return;
        onChange(next);
        setQuery(next);
      }}
      onOpenChange={(open) => {
        if (!open) setQuery(value);
      }}
    >
      <FieldItem>
        <ComboboxLabel>{label}</ComboboxLabel>
        <div className="relative">
          <ComboboxInput
            spellCheck={false}
            placeholder="Leave empty to only select"
            className="font-mono uppercase placeholder:font-sans placeholder:normal-case"
            onFocus={(event) => event.currentTarget.select()}
            onBlur={(event) => {
              const next = event.relatedTarget;
              if (
                !(next instanceof Element && next.closest('[role="listbox"]'))
              ) {
                setQuery(value);
              }
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && shown.length === 0) setQuery(value);
            }}
          />
          <ComboboxTrigger
            aria-label={`Show ${label.toLowerCase()} textures`}
          />
        </div>
      </FieldItem>
      <ComboboxContent>
        <ComboboxEmpty>No textures match.</ComboboxEmpty>
        <ComboboxList>
          {shown.map((option) => (
            <ComboboxItem key={option} value={option} label={option}>
              <TextureSwatch
                name={option}
                picture={picture(option)}
                assets={assets}
                className="size-6 shrink-0 rounded-xs [image-rendering:pixelated]"
              />
              <span className="font-mono">{option}</span>
            </ComboboxItem>
          ))}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

interface ActionPickerProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
}

function ActionPicker({ label, value, onChange }: ActionPickerProps) {
  const groups = lineActionGroups([...lineActionKinds] as LineActionKind[]);
  const items = [
    { value: "", label: "Leave empty to only select" },
    { value: "none", label: "Nothing" },
  ];
  return (
    <Select
      value={value}
      items={[
        ...items,
        ...groups.flatMap((group) =>
          group.items.map((item) => ({ value: item.value, label: item.label })),
        ),
      ]}
      onValueChange={(next) => onChange(next ?? "")}
    >
      <FieldItem>
        <SelectLabel>{label}</SelectLabel>
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
      </FieldItem>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value || "empty"} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
        {groups.map((group) => (
          <SelectGroup key={group.label}>
            <SelectGroupLabel>{group.label}</SelectGroupLabel>
            {group.items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.short ?? item.label}
              </SelectItem>
            ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  );
}

interface PickerProps {
  label: string;
  value: string;
  items: { value: string; label: string }[];
  onChange: (value: string) => void;
}

function Picker({ label, value, items, onChange }: PickerProps) {
  return (
    <Select
      value={value}
      items={items}
      onValueChange={(next) => {
        if (next) onChange(next);
      }}
    >
      <FieldItem>
        <SelectLabel>{label}</SelectLabel>
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
      </FieldItem>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function summaryText({
  kind,
  count,
  matched,
  preview,
  sameAsSource,
}: {
  kind: FindKind;
  count: number;
  matched: ReplaceCount | null;
  preview: ReplaceCount | null;
  sameAsSource: boolean;
}) {
  if (sameAsSource) return "Pick a different value to replace with.";
  if (kind === "wall") {
    const target = preview ?? matched;
    const surfaces = target?.surfaces ?? count;
    const lines = target?.items ?? count;
    if (preview) {
      return `${surfaces} ${plural(surfaces, "surface")} on ${lines} ${plural(lines, "line")} will change. Other textures on those lines stay as they are.`;
    }
    return `${surfaces} ${plural(surfaces, "surface")} on ${lines} ${plural(lines, "line")} match.`;
  }
  if (kind === "floor" || kind === "ceiling") {
    const noun = kind === "floor" ? "floor" : "ceiling";
    const n = preview?.surfaces ?? count;
    return preview
      ? `${n} ${plural(n, noun)} will change.`
      : `${n} ${plural(n, noun)} match.`;
  }
  if (kind === "thing") {
    const n = preview?.items ?? count;
    return preview
      ? `${n} ${plural(n, "thing")} will change.`
      : `${n} ${plural(n, "thing")} match.`;
  }
  if (kind === "action") {
    if (preview) {
      return preview.items < count
        ? `${preview.items} of ${count} ${plural(count, "line")} will change.`
        : `${preview.items} ${plural(preview.items, "line")} will change.`;
    }
    return `${count} ${plural(count, "line")} match.`;
  }
  return `${count} ${plural(count, "room")} match.`;
}

function plural(count: number, word: string) {
  return count === 1 ? word : `${word}s`;
}

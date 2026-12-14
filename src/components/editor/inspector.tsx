import * as React from "react";

import type {
  Complevel,
  DoorSettings,
  GameMap,
  KeyColor,
  LiftSettings,
  LiftTrigger,
  LineActionKind,
  LineSettings,
  LineSide,
  LineTrigger,
  MapSwitch,
  Sector,
  SectorEffect,
  Thing,
  ThingKind,
  ThingSkill,
} from "@/lib/map/types";
import type { SceneAssets } from "@/lib/wad/assets";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { FieldItem, Label } from "@/components/ui/field";
import { NumberField } from "@/components/ui/number-field";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@/components/ui/segmented-control";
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
import { Switch } from "@/components/ui/switch";
import { Toggle, ToggleGroup } from "@/components/ui/toggle";
import { refuseHalfTyped, stepWay } from "@/lib/editor/step-way";
import { thingIcons } from "@/lib/editor/thing-icons";
import { allSkills, appearsOn, skillLabels } from "@/lib/map/balance";
import {
  altDamageLabels,
  damageLabels,
  decodeSectorSpecial,
  encodeSectorSpecial,
  fieldValue,
  generalizedClass,
  generalizedFields,
  generalizedKind,
  generalizedKinds,
  generalizedTrigger,
  getIsDoorClass,
  newGeneralized,
  sectorBases,
  type SectorBits,
  sectorSpecialOf,
  sectorSpecialPatch,
  withField,
} from "@/lib/map/boom";
import {
  ceilingTextures,
  doorTextures,
  floorTextures,
  sectorEffects,
  swappableKinds,
  switchTextures,
  thingCatalog,
  wallTextures,
} from "@/lib/map/catalog";
import { atLeast } from "@/lib/map/complevel";
import {
  compiledSectorTags,
  defaultDoor,
  defaultLift,
  type DoorOpener,
  freeTag,
  gridSize,
  isDoorSecret,
  liftLowestNeighbor,
  type RoomNumber,
  sectorTouchesSecret,
  type SwitchChange,
  withDoorOpener,
} from "@/lib/map/edit";
import { containerOf } from "@/lib/map/geometry";
import {
  actionForSpecial,
  describeLine,
  endsLevel,
  fitLineAction,
  getIsLineActionKind,
  keyColors,
  keysFor,
  lineActionGroups,
  lineActionKinds,
  lineActions,
  lineRooms,
  type LineSides,
  lineSpecial,
  lineUsesTag,
  newLineAction,
  switchAction,
  switchSpecial,
  triggerLabel,
  triggerOptions,
  triggersFor,
  usedFromFront,
} from "@/lib/map/lines";
import {
  describeWalls,
  type LineFlag,
  type WallPaintPart,
} from "@/lib/map/many-lines";
import { describeSurface, surfaceKey, type WallPart } from "@/lib/map/surfaces";
import { flatUse, type TextureUse, wallUse } from "@/lib/map/textures";
import { rankByQuery } from "@/lib/search";
import { type CustomThings, thingCategory } from "@/lib/wad/custom-things";

import { AdvancedSection, InspectorSection } from "./inspector-section";
import { LightSetting } from "./light-setting";
import { MapFocusContext } from "./map-focus";
import { TextureSwatch } from "./surface-panel";
import { type TextureKind, TexturePicker } from "./texture-picker";

const offsetLimit = 32767;
const keyLabels: Record<KeyColor, string> = {
  blue: "Blue key",
  yellow: "Yellow key",
  red: "Red key",
};
const doorOpeners = [
  { value: "use", label: "Use" },
  ...keyColors.map((key) => ({ value: key, label: keyLabels[key] })),
  { value: "switch", label: "Switch" },
];

const partLabels: Record<WallPart, string> = {
  upper: "Upper",
  middle: "Wall",
  lower: "Lower",
};

const rawSpecialLimit = 32767;
const vanillaSectorTypes = 31;
const rawChoice = "raw";

interface Choice {
  value: string;
  label: string;
  short?: string;
  icon?: React.ReactNode;
}

interface SectorInspectorProps {
  map: GameMap;
  sector: Sector;
  assets: SceneAssets;
  onChange: (patch: Partial<Sector>) => void;
}

export function SectorInspector({
  map,
  sector,
  assets,
  onChange,
}: SectorInspectorProps) {
  const { door, lift } = sector;
  const level = map.complevel ?? "vanilla";
  const special = sectorSpecialOf(sector);
  const boom = atLeast(level, "boom") || special > vanillaSectorTypes;
  const writtenTag = compiledSectorTags(map).get(sector.id) ?? 0;
  const autoTag = !sector.tag && writtenTag > 0 ? writtenTag : 0;
  const flats = {
    kind: "flat" as const,
    use: flatUse(map),
    context: sector.name,
  };
  return (
    <>
      <InspectorSection
        title="Height"
        detail={door ? undefined : String(sector.ceiling - sector.floor)}
      >
        <div className="flex items-center gap-2 [&>*]:min-w-0 [&>*]:flex-1">
          {door ? null : (
            <NumberSetting
              label="Ceiling"
              value={sector.ceiling}
              step={8}
              min={-1024}
              max={2048}
              onChange={(ceiling) => onChange({ ceiling })}
            />
          )}
          <NumberSetting
            label="Floor"
            value={sector.floor}
            step={8}
            min={-1024}
            max={1024}
            onChange={(floor) => onChange({ floor })}
          />
        </div>
      </InspectorSection>
      <InspectorSection title="Surfaces">
        <TextureField
          picture={assets.flat}
          assets={assets}
          label="Floor"
          value={sector.floorTexture}
          options={floorTextures}
          browse={flats}
          light={sector.light}
          onChange={(floorTexture) => onChange({ floorTexture })}
        />
        <TextureField
          picture={assets.flat}
          assets={assets}
          label="Ceiling"
          value={sector.ceilingTexture}
          options={ceilingTextures}
          browse={flats}
          light={sector.light}
          onChange={(ceilingTexture) => onChange({ ceilingTexture })}
        />
        <TextureField
          picture={assets.texture}
          assets={assets}
          label="Walls"
          value={sector.wallTexture}
          options={wallTextures}
          browse={{ kind: "wall", use: wallUse(map), context: sector.name }}
          light={sector.light}
          onChange={(wallTexture) =>
            onChange({ wallTexture, wallOverrides: undefined })
          }
        />
      </InspectorSection>
      <InspectorSection title="Behavior">
        <LightSetting
          value={sector.light}
          onChange={(light) => onChange({ light })}
        />
        {boom ? (
          <BoomSectorEffect
            special={special}
            onChange={(next) => onChange(sectorSpecialPatch(next))}
          />
        ) : (
          <ChoiceField
            label="Effect"
            value={sector.effect ?? (sector.rawEffect ? rawChoice : "none")}
            items={[
              ...(sector.rawEffect && !sector.effect
                ? [
                    {
                      value: rawChoice,
                      label: `Special ${sector.rawEffect}`,
                    },
                  ]
                : []),
              { value: "none", label: "None" },
              ...Object.entries(sectorEffects).map(([value, { label }]) => ({
                value,
                label,
              })),
            ]}
            onChange={(effect) => {
              if (effect === rawChoice) return;
              onChange({
                effect:
                  effect === "none" ? undefined : (effect as SectorEffect),
                rawEffect: undefined,
              });
            }}
          />
        )}
      </InspectorSection>
      <InspectorSection title="Door">
        <ToggleField
          label="Opens as a door"
          checked={Boolean(door)}
          onChange={(checked) =>
            onChange({ door: checked ? defaultDoor : undefined })
          }
        />
        {door ? (
          <DoorFields
            map={map}
            sector={sector}
            door={door}
            context={sector.name}
            assets={assets}
            light={sector.light}
            onChange={(next) => onChange({ door: next })}
          />
        ) : null}
      </InspectorSection>
      <InspectorSection title="Lift">
        <ToggleField
          label="Works as a lift"
          checked={Boolean(lift)}
          onChange={(checked) =>
            onChange({ lift: checked ? defaultLift : undefined })
          }
        />
        {lift ? (
          <LiftFields
            map={map}
            sector={sector}
            lift={lift}
            onChange={onChange}
          />
        ) : null}
      </InspectorSection>
      <AdvancedSection
        detail={writtenTag ? `Special, tag ${writtenTag}` : "Special, tag"}
      >
        {boom ? (
          <BoomSectorAdvanced
            special={special}
            level={level}
            onChange={(next) => onChange(sectorSpecialPatch(next))}
          />
        ) : sector.effect ? null : (
          <NumberSetting
            label="Special number"
            value={sector.rawEffect ?? 0}
            step={1}
            min={0}
            max={rawSpecialLimit}
            onChange={(rawEffect) =>
              onChange({ rawEffect: rawEffect || undefined })
            }
          />
        )}
        <TagSetting
          value={autoTag ? null : (sector.tag ?? 0)}
          free={freeTag(map)}
          auto={autoTag || undefined}
          onChange={(tag) => onChange({ tag: tag || undefined })}
        />
      </AdvancedSection>
    </>
  );
}

const mixed = "Mixed";

interface RoomsInspectorProps {
  map: GameMap;
  rooms: Sector[];
  assets: SceneAssets;
  onChange: (patch: Partial<Sector>) => void;
  onShift: (key: RoomNumber, delta: number) => void;
  // True makes every room a door, false makes none one, and settings change
  // every door's.
  onDoor: (
    change:
      | boolean
      | Partial<DoorSettings>
      | ((door: DoorSettings, room: Sector) => DoorSettings),
  ) => void;
}

export function RoomsInspector({
  map,
  rooms,
  assets,
  onChange,
  onShift,
  onDoor,
}: RoomsInspectorProps) {
  const [first] = rooms;
  // What every room agrees on, or null where they differ. A door has no
  // ceiling height of its own, so it has no say in that one.
  const shared = (key: RoomNumber) => {
    const having =
      key === "ceiling" ? rooms.filter((room) => !room.door) : rooms;
    return having.length > 0 &&
      having.every((room) => room[key] === having[0][key])
      ? having[0][key]
      : null;
  };
  const texture = (key: "floorTexture" | "ceilingTexture" | "wallTexture") =>
    rooms.every((room) => room[key] === first[key]) ? first[key] : mixed;
  const textures = (key: "floorTexture" | "ceilingTexture" | "wallTexture") => [
    ...new Set(rooms.map((room) => room[key])),
  ];
  const context = `${rooms.length} rooms`;
  const flats = { kind: "flat" as const, use: flatUse(map), context };
  const light = shared("light");
  const effect = agreed(
    rooms.map(
      (room) =>
        room.effect ?? (room.rawEffect ? `raw:${room.rawEffect}` : "none"),
    ),
  );
  const tag = agreed(rooms.map((room) => room.tag ?? 0));
  const doors = rooms.every((room) => room.door);
  // What every door agrees on, or null where they differ.
  const door = <K extends keyof DoorSettings>(key: K) =>
    agreed(rooms.map((room) => room.door?.[key]));
  const opener = agreed(
    rooms.map((room) => (room.door ? doorOpener(room.door) : null)),
  );
  // The field lists Mixed as a value, which choosing again changes nothing.
  const paint =
    (patch: (name: string) => Partial<Sector>) => (name: string) => {
      if (name !== mixed) onChange(patch(name));
    };
  return (
    <>
      <InspectorSection title="Height" detail={context}>
        <div className="flex items-center gap-2 [&>*]:min-w-0 [&>*]:flex-1">
          {rooms.every((room) => room.door) ? null : (
            <NumberSetting
              label="Ceiling"
              value={shared("ceiling")}
              step={8}
              min={-1024}
              max={2048}
              onChange={(ceiling) => onChange({ ceiling })}
              onShift={(delta) => onShift("ceiling", delta)}
            />
          )}
          <NumberSetting
            label="Floor"
            value={shared("floor")}
            step={8}
            min={-1024}
            max={1024}
            onChange={(floor) => onChange({ floor })}
            onShift={(delta) => onShift("floor", delta)}
          />
        </div>
      </InspectorSection>
      <InspectorSection title="Surfaces">
        <TextureField
          picture={assets.flat}
          assets={assets}
          label="Floor"
          value={texture("floorTexture")}
          mixed={textures("floorTexture")}
          options={floorTextures}
          browse={flats}
          light={light ?? first.light}
          onChange={paint((floorTexture) => ({ floorTexture }))}
        />
        <TextureField
          picture={assets.flat}
          assets={assets}
          label="Ceiling"
          value={texture("ceilingTexture")}
          mixed={textures("ceilingTexture")}
          options={ceilingTextures}
          browse={flats}
          light={light ?? first.light}
          onChange={paint((ceilingTexture) => ({ ceilingTexture }))}
        />
        <TextureField
          picture={assets.texture}
          assets={assets}
          label="Walls"
          value={texture("wallTexture")}
          mixed={textures("wallTexture")}
          options={wallTextures}
          browse={{ kind: "wall", use: wallUse(map), context }}
          light={light ?? first.light}
          onChange={paint((wallTexture) => ({ wallTexture }))}
        />
      </InspectorSection>
      <InspectorSection title="Behavior">
        <NumberSetting
          label="Light level"
          value={light}
          mixedLabel={mixedRange(rooms.map((room) => room.light))}
          step={8}
          min={0}
          max={255}
          onChange={(next) => onChange({ light: next })}
          onShift={(delta) => onShift("light", delta)}
        />
        <ChoiceField
          label="Effect"
          value={effect ?? mixed}
          items={[
            ...(effect === null ? [{ value: mixed, label: mixed }] : []),
            ...(effect?.startsWith("raw:")
              ? [{ value: effect, label: `Special ${effect.slice(4)}` }]
              : []),
            { value: "none", label: "None" },
            ...Object.entries(sectorEffects).map(([value, { label }]) => ({
              value,
              label,
            })),
          ]}
          onChange={(next) => {
            if (next === mixed || next.startsWith("raw:")) return;
            onChange({
              effect: next === "none" ? undefined : (next as SectorEffect),
              rawEffect: undefined,
            });
          }}
        />
      </InspectorSection>
      <InspectorSection title="Door">
        <ToggleField label="Open as doors" checked={doors} onChange={onDoor} />
        {doors && first.door ? (
          <>
            <ChoiceField
              label="Opens with"
              value={opener ?? mixed}
              items={[
                ...(opener === null ? [{ value: mixed, label: mixed }] : []),
                ...doorOpeners,
              ]}
              onChange={(value) => {
                if (value !== mixed) {
                  onDoor((roomDoor) =>
                    withDoorOpener(roomDoor, value as DoorOpener),
                  );
                }
              }}
            />
            <ToggleField
              label="Closes again"
              checked={door("closes") === true}
              onChange={(closes) => onDoor({ closes })}
            />
            <ToggleField
              label="Open fast"
              checked={door("fast") === true}
              onChange={(fast) => onDoor({ fast: fast || undefined })}
            />
            <ToggleField
              label="Secret door"
              checked={rooms.every((room) => isDoorSecret(map, room))}
              onChange={(secret) =>
                onDoor((roomDoor, room) => ({
                  ...roomDoor,
                  secret:
                    secret || sectorTouchesSecret(map, room)
                      ? secret
                      : undefined,
                }))
              }
            />
            <TextureField
              label="Door texture"
              value={door("texture") ?? mixed}
              options={doorTextures}
              browse={{ kind: "wall", use: wallUse(map), context }}
              picture={assets.texture}
              assets={assets}
              light={light ?? first.light}
              whole
              onChange={(texture) => {
                if (texture !== mixed) onDoor({ texture });
              }}
            />
          </>
        ) : null}
      </InspectorSection>
      <AdvancedSection detail="Tag">
        <TagSetting
          value={tag}
          free={freeTag(map)}
          onChange={(next) => onChange({ tag: next || undefined })}
        />
      </AdvancedSection>
    </>
  );
}

interface LineInspectorProps {
  map: GameMap;
  wall: string;
  sector: string;
  assets: SceneAssets;
  onSelectSide: (sector: string) => void;
  onPaint: (part: WallPart, texture: string, wholeRoom?: boolean) => void;
  onLineChange: (patch: Omit<LineSettings, "sides">) => void;
  onSideChange: (patch: LineSide) => void;
  onTargetChange: (sector: string | null) => void;
  onAddSwitch?: () => void;
  onMakeDoor?: () => void;
  // Unset while the walls beside this one already carry its texture on.
  onAlign?: () => void;
}

export function LineInspector({
  map,
  wall,
  sector,
  assets,
  onSelectSide,
  onPaint,
  onLineChange,
  onSideChange,
  onTargetChange,
  onAddSwitch,
  onMakeDoor,
  onAlign,
}: LineInspectorProps) {
  const line = describeLine(map, wall, sector);
  const { settings, twoSided, front, back } = line;
  const side = settings.sides?.[line.sector.id];
  const { action } = settings;
  // A line inside a room has only a middle texture, chosen below.
  const detail = back !== null && back === front;
  const parts: WallPart[] = detail
    ? []
    : twoSided
      ? ["upper", "lower"]
      : ["middle"];
  const fields = parts.flatMap((part) => {
    const info = describeSurface(
      map,
      surfaceKey({ kind: "wall", sector: line.sector.id, wall, part }),
    );
    return info?.paints && info.texture
      ? [{ part, info, texture: info.texture }]
      : [];
  });
  const opensDoor = back?.door?.opensBy === "use";
  const lowersLift =
    !detail &&
    !front.door &&
    !back?.door &&
    (back?.lift?.trigger === "use" ||
      (front.lift?.trigger === "use" && settings.front === front.id) ||
      back?.lift?.trigger === "walk" ||
      front.lift?.trigger === "walk");
  const roomWall = fields.find(
    ({ info, texture }) =>
      info.paints === "wall" &&
      (wallTextures as readonly string[]).includes(texture),
  );
  const doorFace = fields.find(({ info }) => info.paints === "door");
  const target = action?.tag
    ? map.sectors.find((item) => item.tag === action.tag)
    : undefined;
  const level = map.complevel ?? "vanilla";
  const { raw } = settings;
  const generalized = raw && !action ? generalizedKind(raw.special) : null;
  const rawSpecial = raw && !action && !generalized ? raw.special : 0;
  const boomOffered = (atLeast(level, "boom") && !opensDoor) || generalized;
  // A switch, a shot or a press works from the line's front only.
  const frontMatters = action
    ? usedFromFront(action)
    : generalized && raw
      ? generalizedTrigger(raw.special).trigger !== "walk"
      : false;
  // Door tracks and switch art are pegged to the floor unless told otherwise.
  const peggedByDefault =
    line.mapSwitch !== null || (!twoSided && Boolean(line.sector.door));
  const changeAction = (patch: Partial<NonNullable<typeof action>>) => {
    if (action) {
      onLineChange({
        action: fitLineAction(
          { ...action, ...patch },
          line,
          patch.kind === undefined ? action.trigger : undefined,
        ),
      });
    }
  };

  return (
    <>
      <InspectorSection title="Wall textures">
        {back && !detail ? (
          <SegmentedControl
            aria-label="Line side"
            className="self-start"
            value={line.isBack ? back.id : front.id}
            onValueChange={(next) => onSelectSide(next as string)}
          >
            <SegmentedControlItem value={front.id}>
              Front side
            </SegmentedControlItem>
            <SegmentedControlItem value={back.id}>
              Back side
            </SegmentedControlItem>
          </SegmentedControl>
        ) : null}
        {fields.map(({ part, info, texture }) => (
          <TextureField
            key={part}
            picture={assets.texture}
            assets={assets}
            light={line.sector.light}
            whole={info.paints === "door" || info.paints === "switch"}
            browse={
              info.paints === "wall" || info.paints === "door"
                ? {
                    kind: "wall",
                    use: wallUse(map),
                    context:
                      line.back && line.back !== line.front
                        ? `${lineRooms(line)}, ${line.sector.name} side`
                        : lineRooms(line),
                  }
                : undefined
            }
            label={
              info.paints === "door"
                ? "Door"
                : info.paints === "switch"
                  ? "Switch"
                  : partLabels[part]
            }
            value={texture}
            options={info.textures}
            onChange={(texture) => onPaint(part, texture)}
          />
        ))}
        {back && !front.door && !back.door ? (
          <>
            <ToggleField
              label="See-through middle"
              checked={Boolean(side?.middle)}
              onChange={(checked) =>
                onSideChange({ middle: checked ? "MIDGRATE" : undefined })
              }
            />
            {side?.middle ? (
              <TextureField
                label="Middle"
                picture={assets.texture}
                assets={assets}
                light={line.sector.light}
                whole
                value={side.middle}
                options={assets.names.middles}
                onChange={(middle) => onSideChange({ middle })}
              />
            ) : null}
          </>
        ) : null}
        {detail ? null : (
          <Button
            disabled={!onAlign}
            title="Carries this wall's texture on unbroken along the walls beside it"
            onClick={onAlign}
          >
            Align along the room
          </Button>
        )}
        {roomWall ? (
          <Button
            onClick={() => onPaint(roomWall.part, roomWall.texture, true)}
          >
            Use on every wall in this room
          </Button>
        ) : null}
        {doorFace ? (
          <Button
            onClick={() => onPaint(doorFace.part, doorFace.texture, true)}
          >
            Use on the whole door
          </Button>
        ) : null}
      </InspectorSection>
      <InspectorSection title="Action">
        {line.wiredSwitch ? (
          <p className="text-muted-foreground">
            The switch on this line{" "}
            {map.sectors.find((item) => item.id === line.mapSwitch?.door)?.lift
              ? "lowers its lift."
              : "opens its door."}
          </p>
        ) : (
          <>
            <ChoiceField
              label="When triggered"
              value={
                generalized
                  ? `boom:${generalized.class}`
                  : rawSpecial
                    ? rawChoice
                    : (action?.kind ?? "none")
              }
              items={[
                ...(rawSpecial
                  ? [
                      {
                        value: rawChoice,
                        label: `Special ${rawSpecial}`,
                      },
                    ]
                  : []),
                {
                  value: "none",
                  label: opensDoor
                    ? "From door settings"
                    : lowersLift
                      ? "From lift settings"
                      : "Nothing",
                },
              ]}
              groups={[
                ...lineActionGroups(
                  lineActionKinds.filter(
                    (value) =>
                      value === action?.kind ||
                      triggersFor(value, line).length > 0,
                  ),
                ),
                ...(boomOffered
                  ? [
                      {
                        label: "Boom",
                        items: generalizedKinds.map((kind) => ({
                          value: `boom:${kind.class}`,
                          label: kind.label,
                          short: kind.label.replace(/^Boom /, ""),
                        })),
                      },
                    ]
                  : []),
              ]}
              onChange={(kind) => {
                if (kind === rawChoice) return;
                const boom = kind.startsWith("boom:")
                  ? generalizedClass(kind.slice("boom:".length))
                  : null;
                if (boom) {
                  onLineChange({
                    action: undefined,
                    scrolls: undefined,
                    shut: undefined,
                    raw: {
                      special: newGeneralized(boom, line),
                      tag: settings.raw?.tag ?? 0,
                    },
                  });
                } else if (!getIsLineActionKind(kind)) {
                  onLineChange({
                    action: undefined,
                    raw: generalized
                      ? undefined
                      : rawSpecial && raw
                        ? raw.tag
                          ? { special: 0, tag: raw.tag }
                          : undefined
                        : settings.raw,
                  });
                } else if (action) {
                  changeAction({ kind });
                } else {
                  onLineChange({
                    action: newLineAction(line, kind),
                    scrolls: undefined,
                    shut: undefined,
                    raw: undefined,
                  });
                }
              }}
            />
            {onAddSwitch &&
            (!action || endsLevel(action.kind)) &&
            !settings.scrolls &&
            !generalized ? (
              <Button className="self-start" onClick={onAddSwitch}>
                Add a switch
              </Button>
            ) : null}
            {onMakeDoor ? (
              <Button className="self-start" onClick={onMakeDoor}>
                Make a door
              </Button>
            ) : null}
            {opensDoor && !action && !generalized ? (
              <ToggleField
                label="Opens the door from this side"
                checked={!settings.shut}
                onChange={(checked) =>
                  onLineChange({ shut: checked ? undefined : true })
                }
              />
            ) : null}
            {generalized && raw ? (
              <BoomLineFields
                map={map}
                special={raw.special}
                tag={raw.tag}
                sides={line}
                onChange={(special) =>
                  onLineChange({
                    raw: { special, tag: raw.tag },
                  })
                }
                onTargetChange={onTargetChange}
              />
            ) : action ? (
              <>
                <div className="flex items-center items-end gap-2 [&>*]:min-w-0 [&>*]:flex-1">
                  <ChoiceField
                    label="Trigger"
                    value={`${action.trigger}:${action.repeat}`}
                    items={triggerOptions(action, line).map(
                      ({ trigger, repeat }) => ({
                        value: `${trigger}:${repeat}`,
                        label: triggerLabel(trigger, repeat),
                      }),
                    )}
                    onChange={(value) => {
                      const [trigger, repeat] = value.split(":");
                      changeAction({
                        trigger: trigger as LineTrigger,
                        repeat: repeat === "true",
                      });
                    }}
                  />
                  {keysFor(action.kind, action.trigger).length > 0 ? (
                    <ChoiceField
                      label="Needs key"
                      value={action.key ?? "none"}
                      items={[
                        { value: "none", label: "None" },
                        ...keysFor(action.kind, action.trigger).map(
                          (value) => ({ value, label: keyLabels[value] }),
                        ),
                      ]}
                      onChange={(key) =>
                        changeAction({
                          key: key === "none" ? undefined : (key as KeyColor),
                        })
                      }
                    />
                  ) : null}
                </div>
                {lineUsesTag(action) ? (
                  <ChoiceField
                    label={lineActions[action.kind].target ?? "Moves sector"}
                    value={target?.id ?? "none"}
                    items={[
                      { value: "none", label: "Choose a sector" },
                      ...map.sectors.map((item) => ({
                        value: item.id,
                        label: item.name,
                      })),
                    ]}
                    onChange={(next) =>
                      onTargetChange(next === "none" ? null : next)
                    }
                  />
                ) : null}
              </>
            ) : null}
            {frontMatters && detail ? (
              <p className="text-muted-foreground">
                Works from the right-hand side of the direction it was drawn in.
                Flip line in its menu turns it around.
              </p>
            ) : null}
            {frontMatters && back && !detail && !front.door && !back.door ? (
              <ChoiceField
                label="Works from"
                value={front.id}
                items={[front, back].map((item) => ({
                  value: item.id,
                  label: item.name,
                }))}
                onChange={(next) => onLineChange({ front: next })}
              />
            ) : null}
          </>
        )}
      </InspectorSection>
      <AdvancedSection detail="Offsets, flags">
        <div className="flex items-center gap-2 [&>*]:min-w-0 [&>*]:flex-1">
          <NumberSetting
            label="Offset X"
            value={side?.offsetX ?? 0}
            step={1}
            min={-offsetLimit}
            max={offsetLimit}
            onChange={(offsetX) =>
              onSideChange({ offsetX: offsetX || undefined })
            }
          />
          <NumberSetting
            label="Offset Y"
            value={side?.offsetY ?? 0}
            step={1}
            min={-offsetLimit}
            max={offsetLimit}
            onChange={(offsetY) =>
              onSideChange({ offsetY: offsetY || undefined })
            }
          />
        </div>
        {!line.wiredSwitch && !action && !generalized && !opensDoor ? (
          <>
            <ToggleField
              label="Texture scrolls"
              checked={Boolean(settings.scrolls)}
              onChange={(checked) =>
                onLineChange({
                  scrolls: checked || undefined,
                  raw:
                    checked && settings.raw?.special ? undefined : settings.raw,
                })
              }
            />
            {settings.scrolls && detail ? (
              <p className="text-muted-foreground">
                Scrolls on the right-hand side of the direction it was drawn in.
                Flip line in its menu turns it around.
              </p>
            ) : null}
            {settings.scrolls &&
            back &&
            !detail &&
            !front.door &&
            !back.door ? (
              <ChoiceField
                label="Scrolls on"
                value={front.id}
                items={[front, back].map((item) => ({
                  value: item.id,
                  label: `${item.name} side`,
                }))}
                onChange={(next) => onLineChange({ front: next })}
              />
            ) : null}
          </>
        ) : null}
        {!line.wiredSwitch && (action || raw || !opensDoor) ? (
          <div className="flex items-center gap-2 [&>*]:min-w-0 [&>*]:flex-1">
            <NumberSetting
              label="Special number"
              value={action ? (lineSpecial(action) ?? 0) : (raw?.special ?? 0)}
              step={1}
              min={0}
              max={rawSpecialLimit}
              onChange={(special) => {
                // Typing or stepping passes through specials that take no tag,
                // so the line keeps its tag for the number after.
                const tag = action?.tag ?? raw?.tag ?? 0;
                const known = actionForSpecial(special);
                onLineChange(
                  known
                    ? {
                        action: { ...known, tag },
                        raw: undefined,
                        scrolls: undefined,
                        shut: undefined,
                      }
                    : {
                        action: undefined,
                        raw: special || tag ? { special, tag } : undefined,
                        scrolls:
                          special || action ? undefined : settings.scrolls,
                      },
                );
              }}
            />
            {raw && !action ? (
              <TagSetting
                value={raw.tag}
                free={freeTag(map)}
                onChange={(tag) =>
                  onLineChange({
                    raw:
                      raw.special || tag
                        ? { special: raw.special, tag }
                        : undefined,
                  })
                }
              />
            ) : null}
          </div>
        ) : null}
        {twoSided ? (
          <ToggleField
            label="Blocks players and enemies"
            checked={Boolean(settings.blocksAll)}
            onChange={(checked) =>
              onLineChange({ blocksAll: checked || undefined })
            }
          />
        ) : null}
        {settings.solid ||
        (back && !back.door && containerOf(map, front)?.id === back.id) ? (
          <ToggleField
            label="Solid towards the room around it"
            checked={Boolean(settings.solid)}
            onChange={(checked) =>
              onLineChange({ solid: checked || undefined })
            }
          />
        ) : null}
        {shownLineFlags(level, (flag) => Boolean(settings[flag])).map(
          ({ flag, label }) =>
            flag === "lowerFixed" && peggedByDefault ? (
              <ToggleField
                key={flag}
                label="Pegged to the floor"
                checked={settings.lowerFixed !== false}
                onChange={(checked) =>
                  onLineChange({ lowerFixed: checked ? undefined : false })
                }
              />
            ) : (
              <ToggleField
                key={flag}
                label={label}
                checked={Boolean(settings[flag])}
                onChange={(checked) =>
                  onLineChange({ [flag]: checked || undefined })
                }
              />
            ),
        )}
      </AdvancedSection>
    </>
  );
}

const wallPaintParts: { part: WallPaintPart; label: string }[] = [
  { part: "wall", label: "Wall" },
  { part: "upper", label: "Upper" },
  { part: "lower", label: "Lower" },
  { part: "middle", label: "Middle" },
];

interface LinesInspectorProps {
  map: GameMap;
  walls: string[];
  onlySurfaces?: readonly string[] | null;
  assets: SceneAssets;
  onPaint: (texture: string, part?: WallPaintPart) => void;
  onOffset: (key: "offsetX" | "offsetY", value: number, shift: boolean) => void;
  onFlag: (flag: LineFlag, on: boolean) => void;
  onAction: (kind: LineActionKind | null) => void;
  onTag: (tag: number) => void;
  onTargetChange: (sector: string | null) => void;
  onFrontChange: (sector: string) => void;
}

export function LinesInspector({
  map,
  walls,
  onlySurfaces,
  assets,
  onPaint,
  onOffset,
  onFlag,
  onAction,
  onTag,
  onTargetChange,
  onFrontChange,
}: LinesInspectorProps) {
  const look = describeWalls(
    map,
    walls,
    onlySurfaces ? { only: onlySurfaces } : undefined,
  );
  const kind = getIsLineActionKind(look.action) ? look.action : null;
  const target = look.tag
    ? map.sectors.find((item) => item.tag === look.tag)
    : undefined;
  const context = `${walls.length} lines`;
  const use = wallUse(map);
  const activeParts = wallPaintParts.filter(
    ({ part }) => look.parts[part].count > 0,
  );
  return (
    <>
      <InspectorSection title="Wall textures" detail={context}>
        {onlySurfaces && look.surfaceCount > 0 ? (
          <>
            <TextureField
              picture={assets.texture}
              assets={assets}
              label="Wall"
              value={look.texture ?? mixed}
              mixed={look.textures}
              options={wallTextures}
              browse={{ kind: "wall", use, context }}
              light={255}
              onChange={(texture) => {
                if (texture !== mixed) onPaint(texture);
              }}
            />
            <p className="text-muted-foreground">
              {look.surfaceCount}{" "}
              {look.surfaceCount === 1 ? "matching part" : "matching parts"}.
              Other textures on these lines stay as they are.
            </p>
          </>
        ) : activeParts.length > 0 ? (
          activeParts.map(({ part, label }) => {
            const partLook = look.parts[part];
            const isMiddle = part === "middle";
            return (
              <TextureField
                key={part}
                picture={assets.texture}
                assets={assets}
                label={label}
                value={partLook.texture ?? mixed}
                mixed={partLook.textures}
                options={isMiddle ? assets.names.middles : wallTextures}
                browse={isMiddle ? undefined : { kind: "wall", use, context }}
                light={255}
                whole={isMiddle}
                onChange={(texture) => {
                  if (texture !== mixed) onPaint(texture, part);
                }}
              />
            );
          })
        ) : (
          <p className="text-muted-foreground">
            The rooms on either side are level, so these lines show no wall.
          </p>
        )}
      </InspectorSection>
      <InspectorSection title="Action">
        <ChoiceField
          label="When triggered"
          value={look.action ?? mixed}
          items={[
            ...(look.action === null ? [{ value: mixed, label: mixed }] : []),
            ...(look.action === "raw"
              ? [{ value: "raw", label: "Special by number" }]
              : []),
            { value: "none", label: "Nothing" },
          ]}
          groups={lineActionGroups([...lineActionKinds])}
          onChange={(kind) => {
            if (kind === mixed || kind === "raw") return;
            onAction(getIsLineActionKind(kind) ? kind : null);
          }}
        />
        {kind && look.tagged ? (
          <ChoiceField
            label={lineActions[kind].target ?? "Moves sector"}
            value={look.tag === null ? mixed : (target?.id ?? "none")}
            items={[
              ...(look.tag === null ? [{ value: mixed, label: mixed }] : []),
              { value: "none", label: "Choose a sector" },
              ...map.sectors.map((item) => ({
                value: item.id,
                label: item.name,
              })),
            ]}
            onChange={(next) => {
              if (next !== mixed) onTargetChange(next === "none" ? null : next);
            }}
          />
        ) : null}
        {look.sides ? (
          <ChoiceField
            label="Works from"
            value={look.front ?? mixed}
            items={[
              ...(look.front === null ? [{ value: mixed, label: mixed }] : []),
              ...look.sides.map((item) => ({
                value: item.id,
                label: item.name,
              })),
            ]}
            onChange={(next) => {
              if (next !== mixed) onFrontChange(next);
            }}
          />
        ) : null}
      </InspectorSection>
      <AdvancedSection detail="Offsets, flags">
        <div className="flex items-center gap-2 [&>*]:min-w-0 [&>*]:flex-1">
          <NumberSetting
            label="Offset X"
            value={look.offsetX}
            step={1}
            min={-offsetLimit}
            max={offsetLimit}
            onChange={(value) => onOffset("offsetX", value, false)}
            onShift={(delta) => onOffset("offsetX", delta, true)}
          />
          <NumberSetting
            label="Offset Y"
            value={look.offsetY}
            step={1}
            min={-offsetLimit}
            max={offsetLimit}
            onChange={(value) => onOffset("offsetY", value, false)}
            onShift={(delta) => onOffset("offsetY", delta, true)}
          />
        </div>
        {look.tagged ? (
          <TagSetting value={look.tag} free={freeTag(map)} onChange={onTag} />
        ) : null}
        {[
          ...(look.twoSided
            ? [{ flag: "blocksAll", label: "Blocks players and enemies" }]
            : []),
          ...shownLineFlags(map.complevel ?? "vanilla", (flag) =>
            walls.some((wall) => Boolean(map.lines?.[wall]?.[flag])),
          ),
        ].map(({ flag, label }) => (
          <ToggleField
            key={flag}
            label={label}
            checked={look.flags[flag as LineFlag]}
            onChange={(checked) => onFlag(flag as LineFlag, checked)}
          />
        ))}
      </AdvancedSection>
    </>
  );
}

type ThingChange = (thing: Thing) => Partial<Omit<Thing, "id">>;

interface ThingInspectorProps {
  map: GameMap;
  things: Thing[];
  // The things the added DEHACKED patches number.
  custom?: CustomThings;
  grid?: number;
  onChange: (change: ThingChange) => void;
}

export function ThingInspector({
  map,
  things,
  custom = noCustomThings,
  grid = gridSize,
  onChange,
}: ThingInspectorProps) {
  return (
    <ThingFields
      key={things.map((thing) => thing.id).join()}
      things={things}
      level={map.complevel ?? "vanilla"}
      custom={custom}
      grid={grid}
      onChange={onChange}
    />
  );
}

const lineFlags: {
  flag: LineFlag & keyof LineSettings;
  label: string;
  level?: Complevel;
}[] = [
  { flag: "blocksEnemies", label: "Blocks enemies" },
  {
    flag: "blocksPlayers",
    label: "Blocks players only (MBF21)",
    level: "mbf21",
  },
  {
    flag: "blocksWalkers",
    label: "Blocks walking enemies (MBF21)",
    level: "mbf21",
  },
  { flag: "soundBlock", label: "Blocks sound" },
  { flag: "upperFixed", label: "Keep upper texture fixed" },
  { flag: "lowerFixed", label: "Keep lower texture fixed" },
  { flag: "hidden", label: "Hide on automap" },
  { flag: "secret", label: "Look solid on automap" },
  { flag: "mapped", label: "Show on automap from the start" },
  { flag: "passUse", label: "Let use pass through (Boom)", level: "boom" },
];

// A flag the map's engine skips stays listed while it's set, so it can be
// turned off.
function shownLineFlags(level: Complevel, isSet: (flag: LineFlag) => boolean) {
  return lineFlags.filter(
    ({ flag, level: needs }) => !needs || atLeast(level, needs) || isSet(flag),
  );
}

const noCustomThings: CustomThings = new Map();

interface SwitchInspectorProps {
  map: GameMap;
  item: MapSwitch;
  doors: Sector[];
  assets: SceneAssets;
  light: number;
  onChange: (patch: SwitchChange) => void;
}

export function SwitchInspector({
  map,
  item,
  doors,
  assets,
  light,
  onChange,
}: SwitchInspectorProps) {
  const target = item.door
    ? doors.find((door) => door.id === item.door)
    : undefined;
  const action = switchAction(map, item);
  const exit =
    action?.trigger === "switch" &&
    (action.kind === "exit" || action.kind === "exit-secret")
      ? action.kind
      : null;
  const special = target ? switchSpecial(target, item) : null;
  const writtenTag = target ? (compiledSectorTags(map).get(target.id) ?? 0) : 0;
  return (
    <div className="flex flex-col gap-2.5">
      <ChoiceField
        label="Opens"
        value={
          item.door
            ? `room:${item.door}`
            : (exit ?? (action ? "action" : "none"))
        }
        items={[
          { value: "none", label: "Nothing" },
          { value: "exit", label: lineActions.exit.label },
          { value: "exit-secret", label: "Secret exit" },
          ...(action && !exit
            ? [{ value: "action", label: lineActions[action.kind].label }]
            : []),
          ...doors.map((door) => ({
            value: `room:${door.id}`,
            label: door.name,
          })),
        ]}
        onChange={(value) => {
          if (value === "exit" || value === "exit-secret")
            onChange({ exit: value });
          else if (value !== "action")
            onChange({ door: value === "none" ? null : value.slice(5) });
        }}
      />
      {special !== null ? (
        <>
          <FieldItem>
            <Label>Works</Label>
            <SegmentedControl
              aria-label="Works"
              className="self-start"
              value={item.once ? "once" : "repeat"}
              onValueChange={(next) =>
                onChange({ once: next === "once" || undefined })
              }
            >
              <SegmentedControlItem value="once">Once</SegmentedControlItem>
              <SegmentedControlItem value="repeat">
                Every time
              </SegmentedControlItem>
            </SegmentedControl>
          </FieldItem>
          <p className="font-mono text-xs text-muted-foreground">
            Special {special} · Tag {writtenTag}
          </p>
        </>
      ) : null}
      <TextureField
        label="Switch texture"
        value={item.texture}
        options={switchTextures}
        picture={assets.texture}
        assets={assets}
        light={light}
        whole
        onChange={(texture) => onChange({ texture })}
      />
    </div>
  );
}

function mixedRange(values: number[]) {
  const low = Math.min(...values);
  const high = Math.max(...values);
  return low === high ? mixed : `${mixed} · ${low} to ${high}`;
}

function agreed<T>(values: T[]) {
  return values.every((value) => value === values[0]) ? values[0] : null;
}

interface ChoiceFieldProps {
  label: string;
  value: string;
  items: Choice[];
  groups?: { label: string; items: Choice[] }[];
  // Shown before the chosen value.
  icon?: React.ReactNode;
  onChange: (value: string) => void;
}

const closesToMap = new Set([
  "item-press",
  "escape-key",
  "outside-press",
  "trigger-press",
]);

function ChoiceField({
  label,
  value,
  items,
  groups = [],
  icon,
  onChange,
}: ChoiceFieldProps) {
  const returnFocus = React.useContext(MapFocusContext);
  return (
    <Select
      value={value}
      onOpenChange={(open, details) => {
        if (!open && closesToMap.has(details.reason)) returnFocus();
      }}
      items={[...items, ...groups.flatMap((group) => group.items)].map(
        (item) => ({ value: item.value, label: item.label }),
      )}
      onValueChange={(next) => {
        if (next) onChange(next);
      }}
    >
      <FieldItem>
        <SelectLabel>{label}</SelectLabel>
        <SelectTrigger>
          {icon ? (
            <span className="mr-auto flex min-w-0 items-center gap-2">
              {icon}
              <SelectValue />
            </span>
          ) : (
            <SelectValue />
          )}
        </SelectTrigger>
      </FieldItem>
      <SelectContent>
        {items.map(choiceItem)}
        {groups.map((group) => (
          <SelectGroup key={group.label}>
            <SelectGroupLabel>{group.label}</SelectGroupLabel>
            {group.items.map(choiceItem)}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  );
}

function choiceItem(item: Choice) {
  return (
    <SelectItem key={item.value} value={item.value}>
      {item.icon}
      {item.short ?? item.label}
    </SelectItem>
  );
}

interface ToggleFieldProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

function ToggleField({ label, checked, onChange }: ToggleFieldProps) {
  return (
    <label className="flex items-center justify-between gap-2">
      <span>{label}</span>
      <Switch checked={checked} onCheckedChange={onChange} />
    </label>
  );
}

interface TextureFieldProps {
  label: string;
  value: string;
  options: readonly string[];
  picture: SceneAssets["texture"];
  assets: SceneAssets;
  light: number;
  whole?: boolean;
  browse?: { kind: TextureKind; use: TextureUse; context: string };
  // Every texture in use where the selection doesn't agree on one.
  mixed?: readonly string[];
  onChange: (value: string) => void;
}

const mixedSwatchLimit = 3;

function TextureField({
  label,
  value,
  options,
  picture,
  assets,
  light,
  whole,
  browse,
  mixed: mixedTextures = [],
  onChange,
}: TextureFieldProps) {
  const [browsing, setBrowsing] = React.useState(false);
  const browseButton = React.useRef<HTMLButtonElement>(null);
  const isMixed = value === mixed && mixedTextures.length > 1;
  const items =
    isMixed || options.includes(value) ? options : [value, ...options];
  const swatch = isMixed ? (
    <span
      className="flex size-12 overflow-hidden rounded-[3px]"
      title={mixedTextures.join(", ")}
    >
      {mixedTextures.slice(0, mixedSwatchLimit).map((name) => (
        <TextureSwatch
          key={name}
          name={name}
          picture={picture(name)}
          assets={assets}
          light={light}
          whole={whole}
          className="h-full min-w-0 flex-1 object-cover [image-rendering:pixelated]"
        />
      ))}
    </span>
  ) : (
    <TextureSwatch
      name={value}
      picture={picture(value)}
      assets={assets}
      light={light}
      whole={whole}
    />
  );
  return (
    <div className="grid grid-cols-[48px_minmax(0,1fr)] items-end gap-2.5">
      {browse ? (
        <button
          ref={browseButton}
          type="button"
          aria-label={`Browse ${label.toLowerCase()} textures`}
          title="Browse textures"
          className="size-12 cursor-pointer rounded-[3px] border-0 bg-transparent p-0 hover:outline-2 hover:outline-primary"
          onClick={() => setBrowsing(true)}
        >
          {swatch}
        </button>
      ) : (
        swatch
      )}
      <TextureCombobox
        label={label}
        value={isMixed ? "" : value}
        placeholder={
          isMixed ? `Mixed · ${mixedTextures.length} textures` : undefined
        }
        common={items}
        all={
          browse?.kind === "flat"
            ? assets.names.flats
            : browse
              ? assets.names.textures
              : items
        }
        picture={picture}
        assets={assets}
        light={light}
        whole={whole}
        onChange={onChange}
      />
      {browse && browsing ? (
        <TexturePicker
          kind={browse.kind}
          title={`Choose ${label.toLowerCase()} texture`}
          context={browse.context}
          value={isMixed ? "" : value}
          common={options}
          use={browse.use}
          picture={picture}
          assets={assets}
          light={light}
          onApply={onChange}
          onClose={() => {
            setBrowsing(false);
            requestAnimationFrame(() => browseButton.current?.focus());
          }}
        />
      ) : null}
    </div>
  );
}

interface TextureComboboxProps {
  label: string;
  value: string;
  placeholder?: string;
  common: readonly string[];
  all: readonly string[];
  picture: SceneAssets["texture"];
  assets: SceneAssets;
  light: number;
  whole?: boolean;
  onChange: (value: string) => void;
}

const textureMatches = 60;

function TextureCombobox({
  label,
  value,
  placeholder,
  common,
  all,
  picture,
  assets,
  light,
  whole,
  onChange,
}: TextureComboboxProps) {
  const returnFocus = React.useContext(MapFocusContext);
  const [query, setQuery] = React.useState(value);
  const [shownValue, setShownValue] = React.useState(value);
  if (value !== shownValue) {
    setShownValue(value);
    setQuery(value);
  }
  const isSearching = query.trim() !== "" && query !== value;
  const shown = isSearching
    ? rankByQuery(all, query, (name) => [name]).slice(0, textureMatches)
    : common;
  return (
    <Combobox
      value={value}
      query={query}
      filter={false}
      autoHighlight
      onQueryChange={setQuery}
      onValueChange={(next, details) => {
        if (typeof next !== "string" || !next) return;
        onChange(next);
        if (details.reason === "item-press") returnFocus();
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
            placeholder={placeholder}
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
                light={light}
                whole={whole}
                className="size-6 shrink-0 rounded-xs [image-rendering:pixelated]"
              />
              {option}
            </ComboboxItem>
          ))}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

interface NumberSettingProps {
  label: string;
  // Null leaves the field empty, for rooms that don't agree on the value.
  value: number | null;
  step: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  // A step from an empty field, which moves each room from where it is.
  onShift?: (delta: number) => void;
  format?: Intl.NumberFormatOptions;
  // What an empty field says, in place of plain Mixed.
  mixedLabel?: string;
}

function NumberSetting({
  label,
  value,
  step,
  min,
  max,
  onChange,
  onShift,
  format,
  mixedLabel = mixed,
}: NumberSettingProps) {
  return (
    <FieldItem>
      <Label>{label}</Label>
      <NumberField
        label={label}
        value={value}
        placeholder={value === null ? mixedLabel : undefined}
        step={step}
        min={min}
        max={max}
        format={format}
        onValueChange={(next, details) => {
          if (refuseHalfTyped(details) || next === null) return;
          const typed = details.reason === "input-commit";
          // An empty field has nothing to step from, so a step moves each
          // room from where it stands, and only a typed number sets them all.
          if (value !== null || typed) onChange(Math.round(next));
          else onShift?.(stepWay(details) * step);
        }}
      />
    </FieldItem>
  );
}

const tagLimit = 32767;

interface TagSettingProps {
  // Null leaves the field empty, where the items don't agree.
  value: number | null;
  free: number;
  auto?: number;
  onChange: (tag: number) => void;
}

function TagSetting({ value, free, auto, onChange }: TagSettingProps) {
  return (
    <FieldItem>
      <div className="flex items-baseline justify-between gap-2">
        <Label>Tag</Label>
        {auto ? (
          <Button
            variant="text"
            className="text-xs"
            title={`Keep tag ${auto} on this room so other lines can share it`}
            onClick={() => onChange(auto)}
          >
            Keep tag {auto}
          </Button>
        ) : (
          <Button
            variant="text"
            className="text-xs"
            title={`Use tag ${free}, which nothing uses yet`}
            onClick={() => onChange(free)}
          >
            Free tag
          </Button>
        )}
      </div>
      <NumberField
        label="Tag"
        value={value}
        placeholder={auto ? String(auto) : value === null ? mixed : undefined}
        step={1}
        min={0}
        max={tagLimit}
        onValueChange={(next, details) => {
          if (refuseHalfTyped(details) || next === null) return;
          // Items with different tags have nothing to step from, so only a
          // typed tag sets them all.
          const typed = details.reason === "input-commit";
          if (value !== null || typed) onChange(Math.round(next));
        }}
      />
      {auto ? (
        <p className="text-xs text-muted-foreground">
          Written as tag {auto} on build; may change if another tag uses {auto}.
        </p>
      ) : null}
    </FieldItem>
  );
}

interface BoomSectorEffectProps {
  special: number;
  onChange: (special: number) => void;
}

// Boom reads a vanilla effect from the low bits of a sector's special and the
// rest from bits above it, so the fields edit one number together.
function BoomSectorEffect({ special, onChange }: BoomSectorEffectProps) {
  const bits = decodeSectorSpecial(special);
  const set = (patch: Partial<SectorBits>) =>
    onChange(encodeSectorSpecial({ ...bits, ...patch }));
  const exitSpecial = sectorEffects["damage-20-exit"].special;
  const exit = special === exitSpecial;
  const known =
    bits.base === 0 || sectorBases.some((base) => base.value === bits.base);
  return (
    <>
      <div className="flex items-center items-end gap-2 [&>*]:min-w-0 [&>*]:flex-1">
        <ChoiceField
          label="Effect"
          value={String(bits.base)}
          items={[
            { value: "0", label: "None" },
            ...sectorBases.map(({ value, label }) => ({
              value: String(value),
              label,
            })),
            {
              value: String(exitSpecial),
              label: sectorEffects["damage-20-exit"].label,
            },
            ...(known || exit
              ? []
              : [{ value: String(bits.base), label: `Type ${bits.base}` }]),
          ]}
          // Boom ignores the exit type once any bit above it is set.
          onChange={(base) =>
            Number(base) === exitSpecial
              ? onChange(exitSpecial)
              : set({ base: Number(base) })
          }
        />
        {exit ? null : (
          <ChoiceField
            label="Damage"
            value={String(bits.damage)}
            items={(bits.altDamage ? altDamageLabels : damageLabels).map(
              (label, value) => ({ value: String(value), label }),
            )}
            onChange={(damage) => set({ damage: Number(damage) })}
          />
        )}
      </div>
      {exit ? null : (
        <ToggleField
          label="Secret"
          checked={bits.secret}
          onChange={(secret) => set({ secret })}
        />
      )}
    </>
  );
}

interface BoomSectorAdvancedProps {
  special: number;
  level: Complevel;
  onChange: (special: number) => void;
}

function BoomSectorAdvanced({
  special,
  level,
  onChange,
}: BoomSectorAdvancedProps) {
  const bits = decodeSectorSpecial(special);
  const set = (patch: Partial<SectorBits>) =>
    onChange(encodeSectorSpecial({ ...bits, ...patch }));
  const exit = special === sectorEffects["damage-20-exit"].special;
  const mbf21 = atLeast(level, "mbf21") || bits.altDamage || bits.killGrounded;
  return (
    <>
      <NumberSetting
        label="Special number"
        value={special}
        step={1}
        min={0}
        max={rawSpecialLimit}
        onChange={onChange}
      />
      {exit ? null : (
        <>
          <ToggleField
            label="Friction set by a line 223 with its tag"
            checked={bits.friction}
            onChange={(friction) => set({ friction })}
          />
          <ToggleField
            label="Wind or current from a line 224 to 226 with its tag"
            checked={bits.wind}
            onChange={(wind) => set({ wind })}
          />
          {mbf21 ? (
            <>
              <ToggleField
                label="Damage kills instead (MBF21)"
                checked={bits.altDamage}
                onChange={(altDamage) => set({ altDamage })}
              />
              <ToggleField
                label="Kills monsters on the floor (MBF21)"
                checked={bits.killGrounded}
                onChange={(killGrounded) => set({ killGrounded })}
              />
            </>
          ) : null}
        </>
      )}
    </>
  );
}

interface DoorFieldsProps {
  map: GameMap;
  sector: Sector;
  door: DoorSettings;
  context: string;
  assets: SceneAssets;
  light: number;
  onChange: (door: DoorSettings) => void;
}

function DoorFields({
  map,
  sector,
  door,
  context,
  assets,
  light,
  onChange,
}: DoorFieldsProps) {
  return (
    <>
      <ChoiceField
        label="Opens with"
        value={doorOpener(door)}
        items={doorOpeners}
        onChange={(value) =>
          onChange(withDoorOpener(door, value as DoorOpener))
        }
      />
      <ToggleField
        label="Closes again"
        checked={door.closes}
        onChange={(closes) => onChange({ ...door, closes })}
      />
      <ToggleField
        label="Opens fast"
        checked={Boolean(door.fast)}
        onChange={(fast) => onChange({ ...door, fast: fast || undefined })}
      />
      <ToggleField
        label="Secret door"
        checked={isDoorSecret(map, sector)}
        onChange={(secret) =>
          onChange({
            ...door,
            secret:
              secret || sectorTouchesSecret(map, sector) ? secret : undefined,
          })
        }
      />
      <TextureField
        label="Door texture"
        value={door.texture}
        options={doorTextures}
        browse={{ kind: "wall", use: wallUse(map), context }}
        picture={assets.texture}
        assets={assets}
        light={light}
        whole
        onChange={(texture) => onChange({ ...door, texture })}
      />
    </>
  );
}

const liftTriggers: Choice[] = [
  { value: "use", label: "Use" },
  { value: "walk", label: "Walk over" },
  { value: "switch", label: "Switch" },
];
const liftRepeats: Choice[] = [
  { value: "repeat", label: "Every time" },
  { value: "once", label: "Once" },
];

interface LiftFieldsProps {
  map: GameMap;
  sector: Sector;
  lift: LiftSettings;
  onChange: (patch: Partial<Sector>) => void;
}

function LiftFields({ map, sector, lift, onChange }: LiftFieldsProps) {
  const lowest = liftLowestNeighbor(map, sector);
  const low = lift.low ?? lowest ?? sector.floor;
  return (
    <>
      <ChoiceField
        label="Triggered by"
        value={lift.trigger}
        items={liftTriggers}
        onChange={(value) =>
          onChange({ lift: { ...lift, trigger: value as LiftTrigger } })
        }
      />
      <ChoiceField
        label="Works"
        value={lift.repeat ? "repeat" : "once"}
        items={liftRepeats}
        onChange={(value) =>
          onChange({ lift: { ...lift, repeat: value === "repeat" } })
        }
      />
      <ToggleField
        label="Moves fast"
        checked={Boolean(lift.fast)}
        onChange={(fast) =>
          onChange({ lift: { ...lift, fast: fast || undefined } })
        }
      />
      <div className="flex items-center gap-2 [&>*]:min-w-0 [&>*]:flex-1">
        <NumberSetting
          label="Low"
          value={low}
          step={8}
          min={-1024}
          max={1024}
          onChange={(next) =>
            onChange({
              lift: {
                ...lift,
                low: lowest !== null && next === lowest ? undefined : next,
              },
            })
          }
        />
        <NumberSetting
          label="High"
          value={sector.floor}
          step={8}
          min={-1024}
          max={1024}
          onChange={(floor) => onChange({ floor })}
        />
      </div>
    </>
  );
}

interface BoomLineFieldsProps {
  map: GameMap;
  special: number;
  tag: number;
  sides: LineSides;
  onChange: (special: number) => void;
  onTargetChange: (sector: string | null) => void;
}

// A Boom line special is one number with a field for each choice, so the
// fields edit it together.
function BoomLineFields({
  map,
  special,
  tag,
  sides,
  onChange,
  onTargetChange,
}: BoomLineFieldsProps) {
  const kind = generalizedKind(special);
  if (!kind) return null;
  const { trigger } = generalizedTrigger(special);
  const target = tag ? map.sectors.find((item) => item.tag === tag) : undefined;
  return (
    <>
      {generalizedFields(special).map((field) => {
        const value = fieldValue(special, field);
        if (field.width === 1 && field.options[0] === "No") {
          return (
            <ToggleField
              key={field.id}
              label={field.label}
              checked={value === 1}
              onChange={(checked) =>
                onChange(withField(special, field, checked ? 1 : 0))
              }
            />
          );
        }
        // Nothing walks over or presses the back of a wall with nothing
        // behind it, and a pressed door opens whatever is behind its line. A
        // trigger already set stays, once or repeating.
        const items = field.options.flatMap((label, option) =>
          field.id !== "trigger" ||
          option >> 1 === value >> 1 ||
          (option >= 2 && option <= 5) ||
          (option >= 6 && getIsDoorClass(kind)
            ? sides.doorBehind
            : sides.twoSided)
            ? [{ value: String(option), label }]
            : [],
        );
        return (
          <ChoiceField
            key={field.id}
            label={field.label}
            value={String(value)}
            items={items}
            onChange={(next) =>
              onChange(withField(special, field, Number(next)))
            }
          />
        );
      })}
      {trigger === "door" ? null : (
        <ChoiceField
          label={kind.target}
          value={target?.id ?? "none"}
          items={[
            { value: "none", label: "Choose a sector" },
            ...map.sectors.map((item) => ({
              value: item.id,
              label: item.name,
            })),
          ]}
          onChange={(next) => onTargetChange(next === "none" ? null : next)}
        />
      )}
    </>
  );
}

const coordinateLimit = 32000;

const thingFlags: {
  flag: "multiplayer" | "notDeathmatch" | "notCoop" | "friendly";
  label: string;
  enemies?: boolean;
  level?: Complevel;
}[] = [
  { flag: "multiplayer", label: "Only in network games" },
  {
    flag: "notDeathmatch",
    label: "Not in deathmatch (Boom)",
    level: "boom",
  },
  { flag: "notCoop", label: "Not in co-op (Boom)", level: "boom" },
  {
    flag: "friendly",
    label: "Fights for the player (MBF)",
    enemies: true,
    level: "mbf",
  },
];

const degrees: Intl.NumberFormatOptions = {
  style: "unit",
  unit: "degree",
  unitDisplay: "narrow",
};

interface ThingFieldsProps {
  things: Thing[];
  level: Complevel;
  custom: CustomThings;
  grid: number;
  onChange: (change: ThingChange) => void;
}

function ThingFields({
  things,
  level,
  custom,
  grid,
  onChange,
}: ThingFieldsProps) {
  const [first] = things;
  const single = things.length === 1 ? first : null;
  const placed = things.filter(
    (thing) => thingCatalog[thing.kind].category !== "start",
  );
  const getIsEnemy = (thing: Thing) => thingCategory(thing, custom) === "enemy";
  const enemies = things.filter(getIsEnemy);
  const pressed = allSkills.filter((skill) =>
    placed.every((thing) => appearsOn(thing.skills, skill)),
  );
  // A custom thing's number comes from its patch, so it keeps its kind.
  const kinds = things.some((thing) => thing.kind === "custom")
    ? []
    : swappableKinds(first.kind).filter((kind) =>
        things.every((thing) => swappableKinds(thing.kind).includes(kind)),
      );
  const sameKind = things.every((thing) => thing.kind === first.kind);
  const toggleSkill = (skill: ThingSkill, on: boolean) =>
    onChange((thing) => {
      if (thingCatalog[thing.kind].category === "start") return {};
      const next = allSkills.filter((item) =>
        item === skill ? on : appearsOn(thing.skills, item),
      );
      if (next.length === 0) return {};
      return {
        skills: next.length === allSkills.length ? undefined : next,
      };
    });
  return (
    <>
      <InspectorSection title="Placement">
        {kinds.length > 0 ? (
          <ChoiceField
            label="Type"
            value={sameKind ? first.kind : mixed}
            icon={sameKind ? <ThingIcon kind={first.kind} /> : undefined}
            items={[
              ...(sameKind ? [] : [{ value: mixed, label: mixed }]),
              ...kinds.map((kind) => ({
                value: kind,
                label: thingCatalog[kind].label,
                icon: <ThingIcon kind={kind} />,
              })),
            ]}
            onChange={(kind) => {
              if (kind !== mixed) onChange(() => ({ kind: kind as ThingKind }));
            }}
          />
        ) : null}
        <div className="grid grid-cols-2 gap-2">
          {single ? (
            <>
              <NumberSetting
                label="X"
                value={single.x}
                min={-coordinateLimit}
                max={coordinateLimit}
                step={grid}
                onChange={(x) => onChange(() => ({ x }))}
              />
              <NumberSetting
                label="Y"
                value={0 - single.y}
                min={-coordinateLimit}
                max={coordinateLimit}
                step={grid}
                onChange={(y) => onChange(() => ({ y: 0 - y }))}
              />
            </>
          ) : null}
          <NumberSetting
            label="Facing"
            value={first.angle}
            min={0}
            max={359}
            step={45}
            format={degrees}
            onChange={(angle) => onChange(() => ({ angle }))}
          />
        </div>
      </InspectorSection>
      {placed.length > 0 ? (
        <InspectorSection title="Appears on">
          <ToggleGroup
            aria-label="Difficulties"
            multiple
            variant="segmented"
            className="grid-cols-3"
            value={pressed}
            onValueChange={(next) => {
              const changed = allSkills.find(
                (skill) => next.includes(skill) !== pressed.includes(skill),
              );
              if (changed) toggleSkill(changed, next.includes(changed));
            }}
          >
            {allSkills.map((skill) => (
              <Toggle key={skill} value={skill} variant="segmented">
                {skillLabels[skill]}
              </Toggle>
            ))}
          </ToggleGroup>
          {enemies.length > 0 ? (
            <label className="flex items-center gap-2">
              <Checkbox
                checked={enemies.every((thing) => thing.ambush)}
                onCheckedChange={(checked) =>
                  onChange((thing) =>
                    getIsEnemy(thing)
                      ? { ambush: checked === true || undefined }
                      : {},
                  )
                }
              />
              Wait until player is seen
            </label>
          ) : null}
        </InspectorSection>
      ) : null}
      {placed.length > 0 ? (
        <AdvancedSection detail="Flags">
          {thingFlags
            .filter(({ enemies: only }) => !only || enemies.length > 0)
            .filter(
              ({ flag, level: needs, enemies: only }) =>
                !needs ||
                atLeast(level, needs) ||
                (only ? enemies : placed).some((thing) => thing[flag]),
            )
            .map(({ flag, label, enemies: only }) => {
              const applies = only ? enemies : placed;
              return (
                <label key={flag} className="flex items-center gap-2">
                  <Checkbox
                    checked={applies.every((thing) => thing[flag])}
                    onCheckedChange={(checked) =>
                      onChange((thing) =>
                        !only || getIsEnemy(thing)
                          ? { [flag]: checked === true || undefined }
                          : {},
                      )
                    }
                  />
                  {label}
                </label>
              );
            })}
        </AdvancedSection>
      ) : null}
    </>
  );
}

interface ThingIconProps {
  kind: ThingKind;
}

function ThingIcon({ kind }: ThingIconProps) {
  const { icon: Icon, color } = thingIcons[kind];
  return (
    <Icon
      size={14}
      strokeWidth={2.25}
      aria-hidden="true"
      className="shrink-0"
      style={{ color }}
    />
  );
}

function doorOpener({ opensBy, key }: DoorSettings) {
  return opensBy === "use" && key ? key : opensBy;
}

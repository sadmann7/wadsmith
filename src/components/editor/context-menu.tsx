import { ariaKeyshortcuts } from "@ui-sdk/core";
import { createMenuController } from "@ui-sdk/react/menu";
import {
  Box,
  ClipboardPaste,
  Compass,
  Copy,
  CopyPlus,
  Cuboid,
  DoorOpen,
  EyeOff,
  FlipHorizontal2,
  Grid3x3,
  KeyRound,
  Lamp,
  Link,
  LocateFixed,
  type LucideIcon,
  Maximize,
  MousePointer2,
  Package,
  Paintbrush,
  PenLine,
  Plus,
  Puzzle,
  Replace,
  RotateCw,
  Scissors,
  Search,
  Shapes,
  Shield,
  Skull,
  Square,
  ToggleRight,
  Trash2,
  Unlink,
  Video,
  Zap,
} from "lucide-react";
import * as React from "react";

import type { Keymap } from "@/lib/editor/keymap";
import type { EditorShortcut } from "@/lib/editor/shortcuts";
import type { Transform } from "@/lib/map/fragment";
import type { TextureKind } from "@/lib/map/texture-tools";
import type { GameMap, Point, Thing, ThingKind } from "@/lib/map/types";

import {
  Menu,
  MenuCheckboxItem,
  MenuContent,
  type MenuController,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuItemIcon,
  type MenuProps,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuShortcut,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
} from "@/components/ui/menu";
import { useMediaQuery } from "@/hooks/use-media-query";
import {
  getCanStand,
  type MapTarget,
  targetExists,
  viewOfTarget,
  wallMiddle,
} from "@/lib/editor/map-target";
import { thingIcons } from "@/lib/editor/thing-icons";
import { getIsGeneralized } from "@/lib/map/boom";
import { swappableKinds, thingCatalog } from "@/lib/map/catalog";
import {
  addExitSwitch,
  addRoomOnSide,
  addSwitch,
  addThing,
  changeThings,
  connectedCorners,
  defaultDoor,
  faceThings,
  fillHole,
  flipDetailLine,
  freeWallAt,
  landTeleport,
  makePillar,
  removeDetailLine,
  removeHole,
  removeSector,
  removeThings,
  roomCenter,
  roomKeyPrefix,
  type RoomSide,
  setRoomDoor,
  setRoomWalls,
  snapCorners,
  splitWall,
  startFacing,
  switchKeyPrefix,
  thingKeyPrefix,
  updateLine,
  updateSwitch,
  wallKeyPrefix,
} from "@/lib/map/edit";
import {
  containerOf,
  sectorAt,
  sectorVertices,
  wallOwners,
} from "@/lib/map/geometry";
import {
  describeLine,
  fitLineAction,
  getIsLineActionKind,
  getIsTeleport,
  lineActionGroups,
  lineActionKinds,
  newLineAction,
  switchAction,
  triggersFor,
} from "@/lib/map/lines";
import { removeCorner, removeSwitch } from "@/lib/map/reshape";
import {
  type RoomLikeness,
  similarRooms,
  similarThings,
  similarWalls,
  type WallLikeness,
} from "@/lib/map/similar";
import {
  describeSurface,
  paintSurface,
  parseSurface,
  surfaceKey,
  type WallPart,
} from "@/lib/map/surfaces";
import { alignWalls } from "@/lib/map/texture-tools";
import { tooDeepForDoor, validateMap } from "@/lib/map/validate";
import { addWallDoor, getIsSharedWall } from "@/lib/map/wall-door";
import {
  type CustomThings,
  thingLabel as labelOfThing,
  thingKindKey,
} from "@/lib/wad/custom-things";

import type { EditMode } from "./map-editor";

import {
  pickKey,
  thingEntries,
  type ThingEntry,
  thingGroups,
  type ThingPick,
  type ThingTab,
} from "./thing-library";

interface Selection {
  keys?: string[];
  sector?: string | null;
  // The wall the inspector shows, when the keys are walls.
  wall?: { sector: string; wall: string };
}

// Copy, paste and the transforms act on the whole selection, which the
// screen holds, so the menu only asks for them.
interface EditActions {
  canCopy: boolean;
  canTransform: boolean;
  onCopy: () => void;
  onCut: () => void;
  onPaste: (point: Point | null) => void;
  onDuplicate: () => void;
  onTransform: (transform: Transform) => void;
  onTransformBy: () => void;
  onPrefabs: (point: Point | null) => void;
  onCurve: (wall: string) => void;
  onFlip: (wall: string, sides: boolean) => void;
  onStairs: (room: string) => void;
}

// A wall's texture can be picked up and put on other walls, and a texture can
// be swapped for another across the whole map.
interface TextureActions {
  picked: string | null;
  widthOf: (texture: string) => number;
  onPick: (texture: string) => void;
  onReplace: (kind: TextureKind, from: string) => void;
}

// Things are placed from the last used, the recently used, or the library's
// groups, and placing one makes it the one the Thing tool places next.
interface ThingActions {
  recent: readonly ThingPick[];
  kinds: readonly ThingKind[];
  onPlace: (pick: ThingPick) => void;
  onBrowse: () => void;
}

interface MapContextMenuProps {
  controller: MenuController;
  // The keys that work where the menu opened, blank for the rest.
  keys: Keymap;
  map: GameMap;
  target: MapTarget | null;
  customThings: CustomThings;
  things: ThingActions;
  edit: EditActions;
  textures: TextureActions;
  onOpenChange: MenuProps["onOpenChange"];
  onCommit: (map: GameMap, selection?: Selection) => void;
  onSelect: (selection: Selection) => void;
  onMoveCamera: (point: Point) => void;
  onTurnCamera: (point: Point) => void;
  onShow: (target: MapTarget) => void;
  onFindCamera: () => void;
  onFitMap: () => void;
  onDrawRoom: (point: Point) => void;
  grid: number;
  editMode: EditMode;
}

type BodyProps = Omit<MapContextMenuProps, "controller" | "onOpenChange">;

const contentClass = "z-30 w-max min-w-54 max-w-96";
const itemClass = "data-[popup-open]:bg-muted";
const iconClass = "flex w-3.5 shrink-0 justify-center text-muted-foreground";

export function MapContextMenu({
  controller,
  onOpenChange,
  target,
  ...props
}: MapContextMenuProps) {
  return (
    <Menu controller={controller} onOpenChange={onOpenChange}>
      <MenuContent className={contentClass} align="start">
        {target && targetExists(props.map, target) ? (
          <MenuBody {...props} target={target} />
        ) : null}
      </MenuContent>
    </Menu>
  );
}

export const selectionTransforms: {
  value: string;
  label: string;
  shortcut?: EditorShortcut;
  transform: Transform;
}[] = [
  {
    value: "rotate-right",
    label: "Turn a quarter right",
    shortcut: "rotateRight",
    transform: { kind: "rotate", degrees: 90 },
  },
  {
    value: "rotate-left",
    label: "Turn a quarter left",
    shortcut: "rotateLeft",
    transform: { kind: "rotate", degrees: -90 },
  },
  {
    value: "flip-across",
    label: "Flip left to right",
    shortcut: "flipAcross",
    transform: { kind: "mirror", axis: "horizontal" },
  },
  {
    value: "flip-over",
    label: "Flip top to bottom",
    shortcut: "flipOver",
    transform: { kind: "mirror", axis: "vertical" },
  },
  {
    value: "double",
    label: "Double the size",
    transform: { kind: "scale", factor: 2 },
  },
  {
    value: "halve",
    label: "Halve the size",
    transform: { kind: "scale", factor: 0.5 },
  },
];

interface MenuBodyProps extends BodyProps {
  target: MapTarget;
}

function MenuBody({ target, ...props }: MenuBodyProps) {
  const shared = { ...props, target };
  if (target.kind === "things")
    return <ThingsMenu {...shared} ids={target.ids} />;
  if (target.kind === "corners") {
    return <CornersMenu {...shared} ids={target.ids} />;
  }
  if (target.kind === "room")
    return <RoomMenu {...shared} id={target.sector} />;
  if (target.kind === "switch")
    return <SwitchMenu {...shared} id={target.id} />;
  if (target.kind === "wall") {
    return <WallMenu {...shared} sector={target.sector} wall={target.wall} />;
  }
  if (target.kind === "hole") {
    return <HoleMenu {...shared} sector={target.sector} index={target.index} />;
  }
  return <EmptyMenu {...shared} />;
}

const facings = [
  { angle: 0, label: "East" },
  { angle: 45, label: "Northeast" },
  { angle: 90, label: "North" },
  { angle: 135, label: "Northwest" },
  { angle: 180, label: "West" },
  { angle: 225, label: "Southwest" },
  { angle: 270, label: "South" },
  { angle: 315, label: "Southeast" },
];

interface ThingsMenuProps extends BodyProps {
  ids: string[];
  target: MapTarget;
}

function ThingsMenu({ ids, ...props }: ThingsMenuProps) {
  const { map, onCommit } = props;
  const things = ids.flatMap(
    (id) => map.things.find((item) => item.id === id) ?? [],
  );
  const first: Thing | undefined = things[0];
  if (!first) return null;
  const single = things.length === 1;
  const kinds = swappableKinds(first.kind).filter((kind) =>
    things.every((thing) => swappableKinds(thing.kind).includes(kind)),
  );
  const number = map.things.indexOf(first) + 1;
  const sameKind = things.every((thing) => thing.kind === first.kind);
  const sameType = things.every(
    (thing) => thingKindKey(thing) === thingKindKey(first),
  );
  const sameAngle = things.every((thing) => thing.angle === first.angle);
  return (
    <>
      <Heading>
        {single
          ? `${labelOfThing(first, props.customThings)} · Thing ${String(number).padStart(2, "0")}`
          : `${things.length} things`}
      </Heading>
      <SubMenu
        icon={Replace}
        label="Change type"
        disabled={kinds.length === 0}
        reason={
          things.every((thing) => thingCatalog[thing.kind].category === "start")
            ? "Start can't change type"
            : things.every((thing) => thing.kind === "custom")
              ? "Custom thing can't change type"
              : "Selection has mixed types"
        }
      >
        <Choices
          value={sameKind ? first.kind : null}
          items={kinds.map((kind) => ({
            value: kind,
            label: thingCatalog[kind].label,
            ...thingIcons[kind],
          }))}
          onChange={(kind) =>
            onCommit(changeThings(map, ids, kind as ThingKind))
          }
        />
      </SubMenu>
      <SubMenu icon={Compass} label="Face">
        <Choices
          value={sameAngle ? String(first.angle) : null}
          items={facings.map(({ angle, label }) => ({
            value: String(angle),
            label,
          }))}
          onChange={(angle) => onCommit(faceThings(map, ids, Number(angle)))}
        />
      </SubMenu>
      <Item
        icon={MousePointer2}
        onSelect={() =>
          props.onSelect({
            keys: similarThings(map, ids).map((id) => `${thingKeyPrefix}${id}`),
            sector: null,
          })
        }
      >
        {sameType ? "Select all of this type" : "Select all of these types"}
      </Item>
      <Rule />
      {single ? (
        <>
          <ShowItem {...props} />
          <CameraItem {...props} point={{ x: first.x, y: first.y }} />
          <Rule />
        </>
      ) : null}
      <EditItems
        edit={props.edit}
        keys={props.keys}
        point={{ x: first.x, y: first.y }}
      />
      <Rule />
      <Item
        icon={Trash2}
        shortcut="backspace"
        destructive
        onSelect={() =>
          onCommit(removeThings(map, ids), { keys: [], sector: null })
        }
      >
        {single ? "Delete" : `Delete ${things.length} things`}
      </Item>
    </>
  );
}

interface HeadingProps {
  children: React.ReactNode;
}

function Heading({ children }: HeadingProps) {
  return (
    <div className="truncate px-2 pt-1.5 pb-1 text-xs font-medium text-muted-foreground">
      {children}
    </div>
  );
}

interface SubMenuProps {
  icon: LucideIcon;
  label: string;
  disabled?: boolean;
  reason?: string;
  children: React.ReactNode;
}

const phoneQuery = "(max-width: 639px)";

function SubMenu({
  icon: Icon,
  label,
  disabled,
  reason,
  children,
}: SubMenuProps) {
  const content = React.useRef<HTMLDivElement>(null);
  const isPhone = useMediaQuery(phoneQuery);
  const [submenu] = React.useState(() => createMenuController());
  const pressType = React.useRef<string | null>(null);
  const getHasFocus = () =>
    !!content.current?.contains(content.current.ownerDocument.activeElement);
  return (
    <MenuSub controller={submenu}>
      <MenuSubTrigger
        className={itemClass}
        disabled={disabled}
        title={disabled ? reason : undefined}
        onClick={(event) => {
          if (event.detail === 0) return;
          const trigger = event.currentTarget;
          if (isPhone && pressType.current === "touch" && submenu.isOpen()) {
            event.preventDefault();
            submenu.close({
              reason: "trigger-press",
              event: event.nativeEvent,
            });
            trigger.focus({ preventScroll: true });
            return;
          }
          requestAnimationFrame(() => {
            if (trigger.getAttribute("aria-expanded") !== "true") return;
            content.current?.focus({ preventScroll: true });
          });
        }}
        onPointerDown={(event) => {
          pressType.current = event.pointerType;
        }}
        onPointerMove={(event) => {
          if (getHasFocus()) event.preventDefault();
        }}
        onKeyDown={(event) => {
          const popup = content.current;
          if (
            !popup ||
            !isTypeaheadKey(event) ||
            event.currentTarget.getAttribute("aria-expanded") !== "true"
          ) {
            return;
          }
          event.preventDefault();
          event.stopPropagation();
          popup.focus({ preventScroll: true });
          popup.dispatchEvent(
            new KeyboardEvent("keydown", {
              key: event.key,
              code: event.code,
              shiftKey: event.shiftKey,
              bubbles: true,
              cancelable: true,
            }),
          );
        }}
      >
        <MenuItemIcon className={iconClass}>
          <Icon size={14} />
        </MenuItemIcon>
        {label}
        {disabled && reason ? <DisabledReason reason={reason} /> : null}
      </MenuSubTrigger>
      <MenuSubContent
        ref={content}
        className="z-30 w-max max-w-[min(24rem,var(--available-width))] min-w-[min(11rem,var(--available-width))]"
        side={isPhone ? "bottom" : undefined}
        sideOffset={4}
      >
        {children}
      </MenuSubContent>
    </MenuSub>
  );
}

interface ChoicesProps {
  value: string | null;
  items: {
    value: string;
    label: string;
    disabled?: boolean;
    icon?: LucideIcon;
    color?: string;
  }[];
  onChange: (value: string) => void;
}

function Choices({ value, items, onChange }: ChoicesProps) {
  return (
    <MenuRadioGroup value={value} onValueChange={onChange}>
      {items.map((item) => (
        <MenuRadioItem
          key={item.value}
          value={item.value}
          disabled={item.disabled}
          closeOnSelect
          className={itemClass}
        >
          {item.icon ? (
            <MenuItemIcon
              className="flex w-3.5 shrink-0 justify-center"
              style={{ color: item.color }}
            >
              <item.icon size={14} />
            </MenuItemIcon>
          ) : null}
          {item.label}
        </MenuRadioItem>
      ))}
    </MenuRadioGroup>
  );
}

const destructiveIconClass =
  "flex w-3.5 shrink-0 justify-center text-destructive";

interface ItemProps {
  icon: LucideIcon;
  shortcut?: string;
  children: React.ReactNode;
  disabled?: boolean;
  reason?: string;
  destructive?: boolean;
  onSelect: () => void;
}

function Item({
  icon: Icon,
  shortcut,
  children,
  disabled,
  reason,
  destructive,
  ...props
}: ItemProps) {
  return (
    <MenuItem
      className={`${itemClass} data-[destructive]:data-[highlighted]:bg-destructive/10`}
      disabled={disabled}
      destructive={destructive}
      title={disabled ? reason : undefined}
      aria-keyshortcuts={shortcut ? ariaKeyshortcuts(shortcut) : undefined}
      {...props}
    >
      <MenuItemIcon className={destructive ? destructiveIconClass : iconClass}>
        <Icon size={14} />
      </MenuItemIcon>
      {children}
      {disabled && reason ? (
        <DisabledReason reason={reason} />
      ) : shortcut ? (
        <MenuShortcut
          keys={shortcut}
          className={
            destructive
              ? "[&>[data-slot=kbd]]:bg-destructive/10 [&>[data-slot=kbd]]:text-destructive"
              : ""
          }
        />
      ) : null}
    </MenuItem>
  );
}

function Rule() {
  return <MenuSeparator className="-mx-1 my-1 h-px bg-border" />;
}

interface ShowItemProps extends BodyProps {
  target: MapTarget;
}

function ShowItem({ map, keys, target, onShow }: ShowItemProps) {
  return (
    <Item
      icon={Box}
      shortcut={keys.showSelection}
      disabled={!viewOfTarget(map, target)}
      reason="Outside any room"
      onSelect={() => onShow(target)}
    >
      Show in 3D
    </Item>
  );
}

interface EditItemsProps {
  edit: EditActions;
  keys: Keymap;
  point: Point | null;
}

function EditItems({ edit, keys, point }: EditItemsProps) {
  return (
    <>
      <Item
        icon={Scissors}
        shortcut="mod+x"
        disabled={!edit.canCopy}
        reason="Select a room or thing"
        onSelect={edit.onCut}
      >
        Cut
      </Item>
      <Item
        icon={Copy}
        shortcut="mod+c"
        disabled={!edit.canCopy}
        reason="Select a room or thing"
        onSelect={edit.onCopy}
      >
        Copy
      </Item>
      <PasteItem edit={edit} keys={keys} point={point} />
      <Item
        icon={CopyPlus}
        shortcut={keys.duplicate}
        disabled={!edit.canCopy}
        reason="Select a room or thing"
        onSelect={edit.onDuplicate}
      >
        Duplicate
      </Item>
      <TransformMenu
        keys={keys}
        disabled={!edit.canTransform}
        reason="Nothing to transform"
        onTransform={edit.onTransform}
        onTransformBy={edit.onTransformBy}
      />
      <PrefabsItem edit={edit} keys={keys} point={point} />
    </>
  );
}

function PasteItem({ edit, point }: EditItemsProps) {
  return (
    <Item
      icon={ClipboardPaste}
      shortcut="mod+v"
      onSelect={() => edit.onPaste(point)}
    >
      Paste here
    </Item>
  );
}

function PrefabsItem({ edit, point }: EditItemsProps) {
  return (
    <Item icon={Shapes} onSelect={() => edit.onPrefabs(point)}>
      Prefabs…
    </Item>
  );
}

interface TransformMenuProps {
  keys: Keymap;
  disabled?: boolean;
  reason?: string;
  onTransform: (transform: Transform) => void;
  onTransformBy: () => void;
}

function TransformMenu({
  keys,
  disabled,
  reason,
  onTransform,
  onTransformBy,
}: TransformMenuProps) {
  return (
    <SubMenu
      icon={RotateCw}
      label="Transform"
      disabled={disabled}
      reason={reason}
    >
      {selectionTransforms.map(({ value, label, shortcut, transform }) => (
        <MenuItem
          key={value}
          className={itemClass}
          aria-keyshortcuts={
            shortcut && keys[shortcut]
              ? ariaKeyshortcuts(keys[shortcut])
              : undefined
          }
          onSelect={() => onTransform(transform)}
        >
          {label}
          {shortcut && keys[shortcut] ? (
            <MenuShortcut keys={keys[shortcut]} />
          ) : null}
        </MenuItem>
      ))}
      <Rule />
      <MenuItem className={itemClass} onSelect={onTransformBy}>
        Turn or resize by…
      </MenuItem>
    </SubMenu>
  );
}

interface CameraItemProps extends BodyProps {
  point: Point | null;
}

function CameraItem({
  map,
  keys,
  point,
  onMoveCamera,
  onTurnCamera,
}: CameraItemProps) {
  return (
    <>
      <Item
        icon={Video}
        shortcut={keys.look}
        disabled={!getCanStand(map, point)}
        reason="Outside any room"
        onSelect={() => point && onMoveCamera(point)}
      >
        Move camera here
      </Item>
      <Item
        icon={Compass}
        disabled={!point}
        onSelect={() => point && onTurnCamera(point)}
      >
        Point camera here
      </Item>
    </>
  );
}

interface CornersMenuProps extends BodyProps {
  ids: string[];
  target: MapTarget;
}

function CornersMenu({ ids, ...props }: CornersMenuProps) {
  const { map, target, onCommit, onSelect, grid } = props;
  const corners = ids.flatMap((id) => map.vertices[id] ?? []);
  if (corners.length === 0) return null;
  const walls = [...wallOwners(map).keys()].filter((wall) =>
    wall.split("|").includes(ids[0]),
  ).length;
  const snapped = corners.every(({ x, y }) => x % grid === 0 && y % grid === 0);
  const removed = ids.reduce(
    (current, id) => removeCorner(current, id) ?? current,
    map,
  );
  return (
    <>
      <Heading>
        {corners.length === 1
          ? `Corner · ${walls} ${walls === 1 ? "wall" : "walls"}`
          : `${corners.length} corners`}
      </Heading>
      <Item
        icon={Grid3x3}
        disabled={snapped}
        reason="Already on grid"
        onSelect={() => onCommit(snapCorners(map, ids, grid))}
      >
        Snap to grid
      </Item>
      <Item
        icon={MousePointer2}
        onSelect={() =>
          onSelect({ keys: connectedCorners(map, ids), sector: null })
        }
      >
        Select connected rooms
      </Item>
      <Item
        icon={Trash2}
        disabled={removed === map}
        reason="Room needs 3 corners"
        onSelect={() => onCommit(removed, { keys: [], sector: null })}
      >
        {corners.length === 1 ? "Delete corner" : "Delete corners"}
      </Item>
      <TransformMenu
        keys={props.keys}
        disabled={!props.edit.canTransform}
        reason="Nothing to transform"
        onTransform={props.edit.onTransform}
        onTransformBy={props.edit.onTransformBy}
      />
      <Rule />
      <CameraItem {...props} point={target.point ?? corners[0]} />
    </>
  );
}

const roomSides: { side: RoomSide; label: string }[] = [
  { side: "north", label: "North" },
  { side: "east", label: "East" },
  { side: "south", label: "South" },
  { side: "west", label: "West" },
];

const roomLikeness: { by: RoomLikeness; label: string }[] = [
  { by: "floorTexture", label: "Same floor texture" },
  { by: "floor", label: "Same floor height" },
  { by: "light", label: "Same light" },
  { by: "tag", label: "Same tag" },
];

interface RoomMenuProps extends BodyProps {
  id: string;
  target: MapTarget;
}

function RoomMenu({ id, ...props }: RoomMenuProps) {
  const { map, target, onCommit } = props;
  const room = map.sectors.find((sector) => sector.id === id);
  if (!room) return null;
  const point = target.point ?? roomCenter(map, room);
  const copied = { floor: room.floor, ceiling: room.ceiling };
  const roomSideOption = (side: RoomSide) => {
    const next = addRoomOnSide(map, room.id, side, 192, copied);
    if (!next) return { next: null, reason: "No open wall" };
    if (!addsNoProblems(map, next.map)) {
      return { next: null, reason: "Blocked by another room" };
    }
    return { next, reason: undefined };
  };
  const holdsPlayer = map.things.some(
    (thing) => thing.kind === "player" && sectorAt(map, thing) === room,
  );
  const isTooDeep = !room.door && tooDeepForDoor(map, room) !== null;
  const container = containerOf(map, room);
  const holdsThing = map.things.some((thing) => sectorAt(map, thing) === room);
  const { picked } = props.textures;
  const pillar = holdsThing ? null : makePillar(map, room.id);
  const pillarReason = holdsThing
    ? "Remove things first"
    : room.door
      ? "Room is a door"
      : !container
        ? "Must be inside another room"
        : "Room has pillars or lines";
  return (
    <>
      <Heading>
        {room.name} · {room.door ? "Door" : room.lift ? "Lift" : "Room"}
      </Heading>
      <SubMenu icon={Plus} label="Add room">
        {roomSides.map(({ side, label }) => {
          const { next, reason } = roomSideOption(side);
          return (
            <MenuItem
              key={side}
              className={itemClass}
              disabled={!next}
              title={reason}
              onSelect={() =>
                next && onCommit(next.map, { keys: [], sector: next.id })
              }
            >
              {label}
              {reason ? <DisabledReason reason={reason} /> : null}
            </MenuItem>
          );
        })}
      </SubMenu>
      <PlaceMenu {...props} point={point} />
      <Item
        icon={DoorOpen}
        shortcut={props.keys.makeDoor}
        disabled={!room.door && (holdsPlayer || isTooDeep)}
        reason={holdsPlayer ? "Player starts here" : "Too deep for a door"}
        onSelect={() =>
          onCommit(
            setRoomDoor(map, room.id, room.door ? undefined : defaultDoor, {
              rename: true,
            }),
          )
        }
      >
        {room.door ? "Make room" : "Make door"}
      </Item>
      <Item
        icon={Cuboid}
        disabled={!pillar}
        reason={pillarReason}
        onSelect={() =>
          pillar &&
          onCommit(pillar, { keys: [], sector: container?.id ?? null })
        }
      >
        Make pillar
      </Item>
      <Item
        icon={Shapes}
        disabled={Boolean(room.door)}
        reason="Room is a door"
        onSelect={() => props.edit.onStairs(room.id)}
      >
        Build stairs…
      </Item>
      <SubMenu icon={Paintbrush} label="Texture">
        <MenuItem
          className={itemClass}
          disabled={!picked || Boolean(room.door)}
          title={
            room.door
              ? "Room is a door"
              : !picked
                ? "Pick up a texture first"
                : undefined
          }
          onSelect={() =>
            picked && onCommit(setRoomWalls(map, room.id, picked))
          }
        >
          {picked
            ? `Apply ${picked} to every wall`
            : "Apply the picked texture"}
          {room.door ? (
            <DisabledReason reason="Room is a door" />
          ) : !picked ? (
            <DisabledReason reason="Pick up a texture first" />
          ) : null}
        </MenuItem>
        <Rule />
        {(
          [
            ["wall", "walls'", room.wallTexture],
            ["flat", "floor's", room.floorTexture],
            ["flat", "ceiling's", room.ceilingTexture],
          ] as const
        ).map(([kind, whose, texture]) => (
          <MenuItem
            key={whose}
            className={itemClass}
            onSelect={() => props.textures.onReplace(kind, texture)}
          >
            Replace the {whose} {texture} everywhere…
          </MenuItem>
        ))}
      </SubMenu>
      <SubMenu icon={MousePointer2} label="Select similar">
        {roomLikeness.map(({ by, label }) => {
          const disabled = by === "tag" && !room.tag;
          return (
            <MenuItem
              key={by}
              className={itemClass}
              disabled={disabled}
              title={disabled ? "Room has no tag" : undefined}
              onSelect={() => {
                const ids = similarRooms(map, room.id, by);
                if (ids.length === 1) {
                  props.onSelect({ keys: [], sector: ids[0] });
                  return;
                }
                const picked = new Set(ids);
                props.onSelect({
                  // Corner mode picks rooms by their corners, so its handles
                  // show them.
                  keys:
                    props.editMode === "sectors"
                      ? ids.map((id) => `${roomKeyPrefix}${id}`)
                      : [
                          ...new Set(
                            map.sectors
                              .filter((sector) => picked.has(sector.id))
                              .flatMap(sectorVertices),
                          ),
                        ],
                  sector: null,
                });
              }}
            >
              {label}
              {disabled ? <DisabledReason reason="Room has no tag" /> : null}
            </MenuItem>
          );
        })}
      </SubMenu>
      <Rule />
      <EditItems edit={props.edit} keys={props.keys} point={point} />
      <Rule />
      <ShowItem {...props} />
      <CameraItem {...props} point={point} />
      <Rule />
      <Item
        icon={Trash2}
        shortcut="backspace"
        destructive
        onSelect={() =>
          onCommit(removeSector(map, room.id), { keys: [], sector: null })
        }
      >
        {room.door ? "Delete door" : "Delete room"}
      </Item>
    </>
  );
}

function addsNoProblems(map: GameMap, next: GameMap) {
  const known = new Set(validateMap(map).map((issue) => issue.id));
  return validateMap(next).every((issue) => known.has(issue.id));
}

const groupIcons: Record<ThingTab, LucideIcon> = {
  enemy: Skull,
  item: Package,
  key: KeyRound,
  decor: Lamp,
  custom: Puzzle,
};

interface PlaceMenuProps extends BodyProps {
  point: Point | null;
}

function PlaceMenu({
  map,
  point,
  customThings,
  things,
  onCommit,
}: PlaceMenuProps) {
  const entries = thingEntries(things.kinds, customThings);
  const recent = things.recent.flatMap(
    (pick) => entries.find((entry) => entry.key === pickKey(pick)) ?? [],
  );
  const place = (pick: ThingPick) => {
    if (!point) return;
    const placed = addThing(
      map,
      pick.kind,
      point,
      startFacing(map, pick.kind, point),
      1,
      pick.type,
    );
    things.onPlace(pick);
    onCommit(placed.map, {
      keys: [`${thingKeyPrefix}${placed.id}`],
      sector: null,
    });
  };
  return (
    <SubMenu
      icon={recent[0]?.icon ?? Plus}
      label="Place thing"
      disabled={!getCanStand(map, point)}
      reason="Outside any room"
    >
      {recent.length > 0 ? (
        <>
          <MenuGroup>
            <MenuGroupLabel>Recent</MenuGroupLabel>
            {recent.map((entry) => (
              <ThingItem key={entry.key} entry={entry} onPlace={place} />
            ))}
          </MenuGroup>
          <Rule />
        </>
      ) : null}
      {thingGroups(entries).map((group) => (
        <SubMenu
          key={group.value}
          icon={groupIcons[group.value]}
          label={group.label}
        >
          {group.entries.map((entry) => (
            <ThingItem key={entry.key} entry={entry} onPlace={place} />
          ))}
        </SubMenu>
      ))}
      <Rule />
      <Item icon={Search} onSelect={things.onBrowse}>
        Browse all…
      </Item>
    </SubMenu>
  );
}

interface ThingItemProps {
  entry: ThingEntry;
  onPlace: (pick: ThingPick) => void;
}

function ThingItem({ entry, onPlace }: ThingItemProps) {
  return (
    <MenuItem
      className={`${itemClass} items-start py-1 [overflow-wrap:anywhere]`}
      onSelect={() => onPlace(entry.pick)}
    >
      <MenuItemIcon
        className="flex h-lh w-3.5 shrink-0 items-center justify-center"
        style={{ color: entry.color }}
      >
        <entry.icon size={14} />
      </MenuItemIcon>
      {entry.label}
    </MenuItem>
  );
}

interface SwitchMenuProps extends BodyProps {
  id: string;
  target: MapTarget;
}

function SwitchMenu({ id, ...props }: SwitchMenuProps) {
  const { map, onCommit } = props;
  const item = map.switches.find((entry) => entry.id === id);
  if (!item) return null;
  const room = map.sectors.find((sector) => sector.id === item.sector);
  const doors = map.sectors.filter((sector) => sector.door || sector.lift);
  return (
    <>
      <Heading>Switch · {room?.name}</Heading>
      <SubMenu
        icon={Link}
        label="Connect to"
        disabled={!doors.length}
        reason="No doors in map"
      >
        <Choices
          value={item.door}
          items={doors.map((door) => ({ value: door.id, label: door.name }))}
          onChange={(door) => onCommit(updateSwitch(map, id, { door }))}
        />
      </SubMenu>
      <Item
        icon={Unlink}
        disabled={!item.door && !switchAction(map, item)}
        reason="Not connected"
        onSelect={() => onCommit(updateSwitch(map, id, { door: null }))}
      >
        Disconnect
      </Item>
      <Rule />
      <ShowItem {...props} />
      <Rule />
      <Item
        icon={Trash2}
        shortcut="backspace"
        destructive
        onSelect={() =>
          onCommit(removeSwitch(map, id), { keys: [], sector: null })
        }
      >
        Delete switch
      </Item>
    </>
  );
}

const wallLikeness: { by: WallLikeness; label: string }[] = [
  { by: "texture", label: "Same texture" },
  { by: "action", label: "Same action" },
];

interface WallMenuProps extends BodyProps {
  sector: string;
  wall: string;
  target: MapTarget;
}

function WallMenu({ sector, wall, ...props }: WallMenuProps) {
  const { map, target, onCommit, grid } = props;
  const line = describeLine(map, wall, sector);
  const { action, blocksEnemies, hidden, raw } = line.settings;
  const free = freeWallAt(map, wall);
  const detail =
    (wallOwners(map).get(wall) ?? []).filter((item) => item.id === sector)
      .length > 1;
  const corner = splitWall(
    map,
    wall,
    target.point ?? wallMiddle(map, wall),
    grid,
  );
  const middle = splitWall(map, wall, wallMiddle(map, wall), 1);
  const between = getIsSharedWall(map, wall)
    ? addWallDoor(map, wall, defaultDoor)
    : null;
  const door = between && "map" in between ? between : null;
  // The parts of this side that show a wall texture. The map doesn't say
  // which part of an open wall was pressed, so there it is every part the
  // rooms' heights leave showing.
  const pressed = target.surface ? parseSurface(target.surface) : null;
  const part = pressed?.kind === "wall" ? pressed.part : "middle";
  const beyond = [line.front, line.back].find(
    (item) => item && item !== line.sector,
  );
  const parts: WallPart[] =
    part !== "middle" || !beyond || detail
      ? [part]
      : [
          ...(beyond.floor > line.sector.floor ? (["lower"] as const) : []),
          ...(beyond.ceiling < line.sector.ceiling ? (["upper"] as const) : []),
        ];
  const surfaces = parts
    .map((item) => surfaceKey({ kind: "wall", sector, wall, part: item }))
    .filter((key) => describeSurface(map, key)?.paints === "wall");
  const texture = surfaces[0]
    ? (describeSurface(map, surfaces[0])?.texture ?? null)
    : null;
  const { picked } = props.textures;
  const aligned = alignWalls(map, sector, wall, props.textures.widthOf);
  const chooseAction = (kind: string) => {
    if (!getIsLineActionKind(kind)) {
      onCommit(
        updateLine(map, wall, {
          action: undefined,
          raw: raw && getIsGeneralized(raw.special) ? undefined : raw,
        }),
      );
      return;
    }
    const acted = updateLine(map, wall, {
      action: action
        ? fitLineAction({ ...action, kind }, line)
        : newLineAction(line, kind),
      scrolls: undefined,
      raw: undefined,
      shut: undefined,
    });
    const exit = addExitSwitch(acted, wall, target.point, grid);
    if (exit) {
      onCommit(exit.map, {
        keys: [`${switchKeyPrefix}${exit.id}`],
        sector: null,
      });
      return;
    }
    onCommit(getIsTeleport(action?.kind) ? acted : landTeleport(acted, wall));
  };

  return (
    <>
      <Heading>
        {detail ? "Line" : "Wall"} · {line.sector.name}
      </Heading>
      <Item
        icon={ToggleRight}
        disabled={!free}
        reason="Needs a plain outer wall"
        onSelect={() => {
          if (!free) return;
          const added = addSwitch(
            map,
            free,
            target.point ?? wallMiddle(map, wall),
            null,
            grid,
          );
          onCommit(added.map, {
            keys: [`${switchKeyPrefix}${added.id}`],
            sector: null,
          });
        }}
      >
        Add switch
      </Item>
      <Item
        icon={Plus}
        disabled={!corner}
        reason="Too close to a corner"
        onSelect={() =>
          corner && onCommit(corner.map, { keys: [corner.id], sector: null })
        }
      >
        Add corner here
      </Item>
      <Item
        icon={Plus}
        disabled={!middle}
        reason="Wall is too short"
        onSelect={() =>
          middle && onCommit(middle.map, { keys: [middle.id], sector: null })
        }
      >
        Split in the middle
      </Item>
      {between ? (
        <Item
          icon={DoorOpen}
          disabled={!door}
          reason={"brief" in between ? between.brief : undefined}
          onSelect={() =>
            door && onCommit(door.map, { keys: [], sector: door.id })
          }
        >
          Make a door
        </Item>
      ) : null}
      <Item icon={Shapes} onSelect={() => props.edit.onCurve(wall)}>
        Curve…
      </Item>
      {props.edit.canTransform ? (
        <TransformMenu
          keys={props.keys}
          onTransform={props.edit.onTransform}
          onTransformBy={props.edit.onTransformBy}
        />
      ) : null}
      {line.back && !detail && !line.front.door && !line.back.door ? (
        <>
          <Item
            icon={FlipHorizontal2}
            shortcut={props.keys.flipWalls}
            onSelect={() => props.edit.onFlip(wall, false)}
          >
            Flip line
          </Item>
          <Item
            icon={FlipHorizontal2}
            shortcut={props.keys.swapSides}
            onSelect={() => props.edit.onFlip(wall, true)}
          >
            Swap sides' textures
          </Item>
        </>
      ) : null}
      <SubMenu
        icon={Zap}
        label="Action"
        disabled={line.wiredSwitch}
        reason="Wired to a door"
      >
        <Choices
          value={action?.kind ?? "none"}
          items={[{ value: "none", label: "Nothing" }]}
          onChange={chooseAction}
        />
        {lineActionGroups(
          lineActionKinds.filter(
            (value) =>
              value === action?.kind || triggersFor(value, line).length > 0,
          ),
        ).map((group) => (
          <MenuGroup key={group.label}>
            <MenuGroupLabel>{group.label}</MenuGroupLabel>
            <Choices
              value={action?.kind ?? "none"}
              items={group.items.map((item) => ({
                value: item.value,
                label: item.short,
              }))}
              onChange={chooseAction}
            />
          </MenuGroup>
        ))}
      </SubMenu>
      <Rule />
      <CheckItem
        icon={Shield}
        checked={Boolean(blocksEnemies)}
        onChange={(checked) =>
          onCommit(
            updateLine(map, wall, { blocksEnemies: checked || undefined }),
          )
        }
      >
        Blocks enemies
      </CheckItem>
      <CheckItem
        icon={EyeOff}
        checked={Boolean(hidden)}
        onChange={(checked) =>
          onCommit(updateLine(map, wall, { hidden: checked || undefined }))
        }
      >
        Hide on automap
      </CheckItem>
      {detail ? null : (
        <SubMenu
          icon={Paintbrush}
          label="Texture"
          disabled={!texture && aligned === map}
          reason="No wall texture showing"
        >
          <MenuItem
            className={itemClass}
            disabled={aligned === map}
            title={aligned === map ? "Already aligned" : undefined}
            onSelect={() => onCommit(aligned)}
          >
            Align along the room
            {aligned === map ? (
              <DisabledReason reason="Already aligned" />
            ) : null}
          </MenuItem>
          <MenuItem
            className={itemClass}
            disabled={!texture}
            title={!texture ? "No wall texture showing" : undefined}
            onSelect={() => texture && props.textures.onPick(texture)}
          >
            {texture ? `Pick up ${texture}` : "Pick up the texture"}
            {!texture ? (
              <DisabledReason reason="No wall texture showing" />
            ) : null}
          </MenuItem>
          <MenuItem
            className={itemClass}
            disabled={
              !picked ||
              surfaces.every(
                (key) => describeSurface(map, key)?.texture === picked,
              )
            }
            title={
              !picked
                ? "Pick up a texture first"
                : surfaces.every(
                      (key) => describeSurface(map, key)?.texture === picked,
                    )
                  ? "Already uses this texture"
                  : undefined
            }
            onSelect={() =>
              picked &&
              onCommit(
                surfaces.reduce(
                  (next, key) => paintSurface(next, key, picked),
                  map,
                ),
              )
            }
          >
            {picked ? `Apply ${picked}` : "Apply the picked texture"}
            {!picked ? (
              <DisabledReason reason="Pick up a texture first" />
            ) : surfaces.every(
                (key) => describeSurface(map, key)?.texture === picked,
              ) ? (
              <DisabledReason reason="Already uses this texture" />
            ) : null}
          </MenuItem>
          <Rule />
          <MenuItem
            className={itemClass}
            disabled={!texture}
            title={!texture ? "No wall texture showing" : undefined}
            onSelect={() =>
              texture && props.textures.onReplace("wall", texture)
            }
          >
            {texture
              ? `Replace ${texture} everywhere…`
              : "Replace the texture everywhere…"}
            {!texture ? (
              <DisabledReason reason="No wall texture showing" />
            ) : null}
          </MenuItem>
        </SubMenu>
      )}
      <SubMenu icon={MousePointer2} label="Select similar">
        {wallLikeness.map(({ by, label }) => {
          const disabled =
            by === "action" && !action && !raw && !line.wiredSwitch;
          return (
            <MenuItem
              key={by}
              className={itemClass}
              disabled={disabled}
              title={disabled ? "Wall has no action" : undefined}
              onSelect={() =>
                props.onSelect({
                  keys: similarWalls(map, wall, sector, by).map(
                    (item) => `${wallKeyPrefix}${item}`,
                  ),
                  sector: null,
                  wall: { sector, wall },
                })
              }
            >
              {label}
              {disabled ? <DisabledReason reason="Wall has no action" /> : null}
            </MenuItem>
          );
        })}
      </SubMenu>
      <Rule />
      <ShowItem {...props} />
      {detail ? (
        <>
          <Rule />
          <Item
            icon={FlipHorizontal2}
            onSelect={() => onCommit(flipDetailLine(map, sector, wall))}
          >
            Flip line
          </Item>
          <Item
            icon={Trash2}
            destructive
            onSelect={() =>
              onCommit(removeDetailLine(map, sector, wall), {
                keys: [],
                sector: null,
              })
            }
          >
            Delete line
          </Item>
        </>
      ) : null}
    </>
  );
}

interface CheckItemProps {
  icon: LucideIcon;
  checked: boolean;
  children: string;
  onChange: (checked: boolean) => void;
}

function CheckItem({
  icon: Icon,
  checked,
  children,
  onChange,
}: CheckItemProps) {
  return (
    <MenuCheckboxItem
      value={children}
      className={itemClass}
      checked={checked}
      closeOnSelect
      onCheckedChange={onChange}
    >
      <MenuItemIcon className={iconClass}>
        <Icon size={14} />
      </MenuItemIcon>
      {children}
    </MenuCheckboxItem>
  );
}

interface HoleMenuProps extends BodyProps {
  sector: string;
  index: number;
  target: MapTarget;
}

function HoleMenu({ sector, index, ...props }: HoleMenuProps) {
  const { map, onCommit } = props;
  const room = map.sectors.find((item) => item.id === sector);
  if (!room) return null;
  return (
    <>
      <Heading>Pillar · {room.name}</Heading>
      <Item
        icon={Square}
        onSelect={() => {
          const filled = fillHole(map, sector, index);
          if (filled) onCommit(filled.map, { keys: [], sector: filled.id });
        }}
      >
        Make room
      </Item>
      <Rule />
      <ShowItem {...props} />
      <Rule />
      <Item
        icon={Trash2}
        destructive
        onSelect={() =>
          onCommit(removeHole(map, sector, index), { keys: [], sector })
        }
      >
        Delete pillar
      </Item>
    </>
  );
}

interface EmptyMenuProps extends BodyProps {
  target: MapTarget;
}

function EmptyMenu(props: EmptyMenuProps) {
  const { target, onDrawRoom, onFindCamera, onFitMap } = props;
  const { point } = target;
  return (
    <>
      <Heading>Empty map</Heading>
      <Item
        icon={PenLine}
        disabled={!point}
        reason="Pick a spot on the map"
        onSelect={() => point && onDrawRoom(point)}
      >
        Draw room here
      </Item>
      <PlaceMenu {...props} point={point} />
      <PasteItem edit={props.edit} keys={props.keys} point={point} />
      <PrefabsItem edit={props.edit} keys={props.keys} point={point} />
      <Rule />
      <CameraItem {...props} point={point} />
      <Item
        icon={LocateFixed}
        shortcut={props.keys.findCamera}
        onSelect={onFindCamera}
      >
        Find camera
      </Item>
      <Item icon={Maximize} shortcut={props.keys.fitMap} onSelect={onFitMap}>
        Fit map
      </Item>
    </>
  );
}

interface DisabledReasonProps {
  reason: string;
}

function DisabledReason({ reason }: DisabledReasonProps) {
  return (
    <span className="ml-auto pl-3 text-xs text-muted-foreground">
      <span className="sr-only"> — </span>
      {reason}
    </span>
  );
}

function isTypeaheadKey(event: React.KeyboardEvent) {
  return (
    event.key.length === 1 &&
    event.key !== " " &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey
  );
}

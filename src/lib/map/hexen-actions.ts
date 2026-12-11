import { defined } from "@/lib/defined";

import {
  type BoomField,
  decodeSectorSpecial,
  encodeSectorSpecial,
  fieldValue,
  type GeneralizedClass,
  generalizedClass,
  generalizedKind,
  withField,
} from "./boom";
import { hexenSpecialNames } from "./hexen-special-names";

export type HexenTrigger = "walk" | "use" | "shoot" | "monster-walk" | "none";

export interface HexenAction {
  special: number;
  id: number;
  args: number[];
  trigger: HexenTrigger;
  repeat: boolean;
  monsters?: boolean;
}

export const actionChanges = [
  "trigger",
  "repeat",
  "monsters",
  "key",
  "speed",
  "delay",
  "height",
  "step",
  "stairs reset",
  "where it stops",
  "damage",
  "crushing",
  "stopping",
  "floor lock",
  "texture",
  "light",
  "timing",
  "sound",
  "fog",
  "angle",
  "start spot",
  "which parts scroll",
  "opacity",
  "blending",
  "Boom bug",
] as const;

export type ActionChange = (typeof actionChanges)[number];

export interface DoomAction {
  special: number;
  tag: number;
  changes: ActionChange[];
}

type Arg = number | "tag" | null;

type Translation = [
  doom: number,
  trigger: HexenTrigger,
  repeat: boolean,
  special: number,
  args: Arg[],
];

interface Move {
  kind: string;
  target: number;
  light: number;
  values: Record<string, number>;
}

type Read = (args: number[], id: number) => Move | null;

const specialNumbers = new Map(
  Object.entries(hexenSpecialNames).map(([special, name]) => [
    name,
    Number(special),
  ]),
);

const doorSpeed = { slow: 16, fast: 64 };
const doorWait = 150;
const doorCloseWait = 240;
const floorSpeed = { slow: 8, fast: 32 };
const ceilingSpeed = { slow: 8, fast: 16 };
const liftSpeed = { slow: 32, fast: 64 };
const liftWait = 105;
const perpetualSpeed = 8;
const raiseAndChangeSpeed = 4;
const stairSpeed = { slow: 2, fast: 16 };
const crushDamage = 10;
const scrollSpeed = 64;
const blinkTics = { bright: 5, dark: 35 };

const anyRed = 129;
const anyBlue = 130;
const anyYellow = 131;

const floorTargets = [
  "highest-floor",
  "lowest-floor",
  "nearest-floor",
  "lowest-ceiling",
  "ceiling",
  "texture",
];
const ceilingTargets = [
  "highest-ceiling",
  "lowest-ceiling",
  "nearest-ceiling",
  "highest-floor",
  "floor",
  "texture",
];

interface PlaneMove {
  speed: number;
  height?: number;
  offset?: number;
  change?: number;
  model?: number;
  damage?: number;
  stops?: number;
  keepsMoving?: number;
}

interface KeyLock {
  color: string;
  kind: number;
}

const doorKinds = ["raise", "open", "close-wait-open", "close"];

const liftTargets = [
  "lowest-floor",
  "nearest-floor",
  "lowest-ceiling",
  "perpetual",
];

interface StairMove {
  speed: number;
  step: number;
  stepDelay?: number;
  reset: number;
  ignoresTextures?: boolean;
  crushes?: boolean;
}

interface CrusherMove {
  speed: number;
  returnSpeed: number;
  offset: number;
  isSilent: boolean;
  damage: number;
  stops: boolean;
  slows: boolean;
}

const readers = new Map<number, Read>(
  Object.entries({
    Door_Close: ([tag, speed, light]) => door("close", tag, speed, 0, 0, light),
    Door_Open: ([tag, speed, light]) => door("open", tag, speed, 0, 0, light),
    Door_Raise: ([tag, speed, delay, light]) =>
      door("raise", tag, speed, delay, 0, light),
    Door_LockedRaise: ([tag, speed, delay, lock, light]) =>
      door(delay ? "raise" : "open", tag, speed, delay, lock, light),
    Door_CloseWaitOpen: ([tag, speed, delay, light]) =>
      door("close-wait-open", tag, speed, ticsOfOctics(delay), 0, light),
    Generic_Door: ([tag, speed, kind, delay, lock]) =>
      door(
        defined(doorKinds[kind & 3]),
        kind & 128 ? 0 : tag,
        speed,
        ticsOfOctics(delay),
        lock,
        kind & 128 ? tag : 0,
      ),
    Floor_LowerByValue: ([tag, speed, height]) =>
      plane("floor", "by", false, tag, { speed, height }),
    Floor_LowerByValueTimes8: ([tag, speed, height]) =>
      plane("floor", "by", false, tag, { speed, height: height * 8 }),
    Floor_RaiseByValue: ([tag, speed, height]) =>
      plane("floor", "by", true, tag, { speed, height }),
    Floor_RaiseByValueTimes8: ([tag, speed, height]) =>
      plane("floor", "by", true, tag, { speed, height: height * 8 }),
    Floor_RaiseByValueTxTy: ([tag, speed, height]) =>
      plane("floor", "by", true, tag, { speed, height, change: 3 }),
    Floor_LowerToLowest: ([tag, speed]) =>
      plane("floor", "lowest-floor", false, tag, { speed }),
    Floor_LowerToLowestTxTy: ([tag, speed]) =>
      plane("floor", "lowest-floor", false, tag, { speed, change: 3 }),
    Floor_LowerToNearest: ([tag, speed]) =>
      plane("floor", "nearest-floor", false, tag, { speed }),
    Floor_RaiseToNearest: ([tag, speed]) =>
      plane("floor", "nearest-floor", true, tag, { speed }),
    Floor_RaiseToHighest: ([tag, speed]) =>
      plane("floor", "highest-floor", true, tag, { speed }),
    Floor_LowerToHighest: ([tag, speed, adjust]) =>
      plane("floor", "highest-floor", false, tag, {
        speed,
        offset: adjust - 128,
      }),
    Floor_RaiseToLowestCeiling: ([tag, speed]) =>
      plane("floor", "lowest-ceiling", true, tag, { speed }),
    Floor_RaiseByTexture: ([tag, speed]) =>
      plane("floor", "texture", true, tag, { speed }),
    Floor_RaiseAndCrush: ([tag, speed, damage, mode]) =>
      plane("floor", "ceiling", true, tag, {
        speed,
        offset: -8,
        damage,
        keepsMoving: floorKeepsMoving(mode),
      }),
    Floor_RaiseAndCrushDoom: ([tag, speed, damage, mode]) =>
      plane("floor", "lowest-ceiling", true, tag, {
        speed,
        offset: -8,
        damage,
        keepsMoving: floorKeepsMoving(mode),
      }),
    Floor_TransferTrigger: ([tag]) =>
      move("floor:transfer", tag, { change: 3, model: 0 }),
    Floor_TransferNumeric: ([tag]) =>
      move("floor:transfer", tag, { change: 3, model: 1 }),
    Generic_Floor: genericPlane("floor", floorTargets),
    Ceiling_LowerByValue: ([tag, speed, height]) =>
      plane("ceiling", "by", false, tag, { speed, height }),
    Ceiling_LowerByValueTimes8: ([tag, speed, height]) =>
      plane("ceiling", "by", false, tag, { speed, height: height * 8 }),
    Ceiling_RaiseByValue: ([tag, speed, height]) =>
      plane("ceiling", "by", true, tag, { speed, height }),
    Ceiling_RaiseByValueTimes8: ([tag, speed, height]) =>
      plane("ceiling", "by", true, tag, { speed, height: height * 8 }),
    Ceiling_LowerToFloor: ([tag, speed]) =>
      plane("ceiling", "floor", false, tag, { speed }),
    Ceiling_LowerToLowest: ([tag, speed]) =>
      plane("ceiling", "lowest-ceiling", false, tag, { speed }),
    Ceiling_LowerToHighestFloor: ([tag, speed]) =>
      plane("ceiling", "highest-floor", false, tag, { speed }),
    Ceiling_RaiseToNearest: ([tag, speed]) =>
      plane("ceiling", "nearest-ceiling", true, tag, { speed }),
    Ceiling_RaiseToHighest: ([tag, speed, change]) =>
      plane("ceiling", "highest-ceiling", true, tag, { speed, change }),
    Ceiling_LowerAndCrush: ([tag, speed, damage, mode]) =>
      plane("ceiling", "floor", false, tag, {
        speed,
        offset: 8,
        damage,
        stops: ceilingStops(mode),
      }),
    Ceiling_LowerAndCrushDist: ([tag, speed, damage, offset, mode]) =>
      plane("ceiling", "floor", false, tag, {
        speed,
        offset,
        damage,
        stops: ceilingStops(mode),
      }),
    Generic_Ceiling: genericPlane("ceiling", ceilingTargets),
    Plat_DownWaitUpStay: ([tag, speed, delay]) =>
      lift("lowest-floor", tag, speed, delay, 8),
    Plat_DownWaitUpStayLip: ([tag, speed, delay, lip, sound]) =>
      lift("lowest-floor", tag, speed, delay, lip, sound),
    Plat_PerpetualRaise: ([tag, speed, delay]) =>
      lift("perpetual", tag, speed, delay, 8),
    Plat_PerpetualRaiseLip: ([tag, speed, delay, lip]) =>
      lift("perpetual", tag, speed, delay, lip),
    Generic_Lift: ([tag, speed, delay, type]) => {
      const target = liftTargets[type - 1];
      return target ? lift(target, tag, speed, ticsOfOctics(delay), 0) : null;
    },
    Plat_Stop: ([tag]) => move("lift:stop", tag),
    Plat_ToggleCeiling: ([tag]) => move("lift:toggle", tag),
    Plat_UpByValueStayTx: ([tag, speed, height]) =>
      move("platform:raise-by", tag, { speed, height: height * 8 }),
    Plat_RaiseAndStayTx0: ([tag, speed, lockout]) =>
      move("platform:raise-to-nearest", tag, {
        speed,
        lockout: lockout === 2 ? 1 : 0,
      }),
    Stairs_BuildUpDoom: ([tag, speed, step, stepDelay, reset]) =>
      stairs(true, tag, { speed, step, stepDelay, reset }),
    Stairs_BuildUpDoomCrush: ([tag, speed, step, stepDelay, reset]) =>
      stairs(true, tag, { speed, step, stepDelay, reset, crushes: true }),
    Generic_Stairs: ([tag, speed, step, flags, reset]) =>
      stairs(Boolean(flags & 1), tag, {
        speed,
        step,
        reset,
        ignoresTextures: Boolean(flags & 2),
      }),
    Ceiling_CrushAndRaise: ([tag, speed, damage, mode]) =>
      modeCrusher(tag, speed, speed / 2, 0, false, damage, mode),
    Ceiling_CrushAndRaiseA: ([tag, speed, returnSpeed, damage, mode]) =>
      modeCrusher(tag, speed, returnSpeed, 0, false, damage, mode),
    Ceiling_CrushAndRaiseSilentA: ([tag, speed, returnSpeed, damage, mode]) =>
      modeCrusher(tag, speed, returnSpeed, 0, true, damage, mode),
    Ceiling_CrushAndRaiseDist: ([tag, offset, speed, damage, mode]) =>
      modeCrusher(tag, speed, speed, offset, false, damage, mode),
    Ceiling_CrushAndRaiseSilentDist: ([tag, offset, speed, damage, mode]) =>
      modeCrusher(tag, speed, speed, offset, true, damage, mode),
    Generic_Crusher: genericCrusher(0, false),
    Generic_Crusher2: genericCrusher(0, true),
    Generic_CrusherDist: genericCrusher(8, false),
    Ceiling_CrushStop: ([tag, remove]) =>
      move("crusher:stop", tag, { stops: remove === 2 ? 1 : 0 }),
    Elevator_RaiseToNearest: ([tag, speed]) =>
      move("elevator:up", tag, { speed }),
    Elevator_LowerToNearest: ([tag, speed]) =>
      move("elevator:down", tag, { speed }),
    Elevator_MoveToFloor: ([tag, speed]) =>
      move("elevator:to-line", tag, { speed }),
    Floor_Donut: ([tag]) => move("donut", tag),
    Light_ChangeToValue: ([tag, level]) => move("light:level", tag, { level }),
    Light_MinNeighbor: ([tag]) => move("light:darkest", tag),
    Light_MaxNeighbor: ([tag]) => move("light:brightest", tag),
    Light_StrobeDoom: ([tag, bright, dark]) =>
      move("light:blink", tag, { bright, dark }),
    Exit_Normal: ([spot]) => move("exit:normal", 0, { spot }),
    Exit_Secret: ([spot]) => move("exit:secret", 0, { spot }),
    Teleport: ([thing, tag, noSourceFog]) =>
      thing || !tag
        ? null
        : move("teleport:thing", tag, {
            fog: noSourceFog ? 1 : 2,
            angle: 1,
            keepsHeight: 0,
          }),
    Teleport_NoFog: ([thing, angle, tag, keepsHeight]) =>
      thing || !tag || angle > 3
        ? null
        : move("teleport:thing", tag, {
            fog: 0,
            angle,
            keepsHeight: keepsHeight ? 1 : 0,
          }),
    Teleport_Line: ([, destination, flip]) =>
      destination
        ? move("teleport:line", destination, { flip: flip ? 1 : 0 })
        : null,
    Scroll_Texture_Left: ([speed, flags]) =>
      move("scroll:left", 0, { speed, parts: scrollParts(flags) }),
    Scroll_Texture_Right: ([speed, flags]) =>
      move("scroll:right", 0, { speed, parts: scrollParts(flags) }),
    Scroll_Texture_Offsets: ([flags, ...rest]) =>
      rest.some(Boolean)
        ? null
        : move("scroll:offsets", 0, { parts: scrollParts(flags) }),
    Scroll_Ceiling: ([tag, bits]) => scroller("ceiling", tag, bits),
    Scroll_Floor: ([tag, bits, type]) =>
      type > 2 ? null : scroller("floor", tag, bits, `:${type}`),
    Scroll_Texture_Model: ([line, bits], id) =>
      line || id ? scroller("wall", line || id, bits | 4) : null,
    Transfer_FloorLight: ([tag]) => move("transfer:floor-light", tag),
    Transfer_CeilingLight: ([tag]) => move("transfer:ceiling-light", tag),
    Transfer_Heights: ([tag, flags]) =>
      flags & ~32
        ? null
        : move("transfer:heights", tag, { keepsLight: flags ? 1 : 0 }),
    TranslucentLine: ([line, , additive]) =>
      move("translucent", line, { additive: additive ? 1 : 0 }),
    Sector_SetFriction: ([tag, amount]) =>
      amount ? null : move("pusher:friction", tag),
    Sector_SetWind: ([tag, , , useLine]) =>
      useLine === 1 ? move("pusher:wind", tag) : null,
    Sector_SetCurrent: ([tag, , , useLine]) =>
      useLine === 1 ? move("pusher:current", tag) : null,
    PointPush_SetForce: ([tag, thing, , useLine]) =>
      useLine === 1 && !thing ? move("pusher:point", tag) : null,
  } satisfies Record<string, Read>).map(([name, read]) => [
    special(name),
    read,
  ]),
);

const keyLocks = new Map<number, KeyLock>([
  [0, { color: "none", kind: 0 }],
  [1, { color: "red", kind: 1 }],
  [2, { color: "blue", kind: 1 }],
  [3, { color: "yellow", kind: 1 }],
  [4, { color: "red", kind: 2 }],
  [5, { color: "blue", kind: 2 }],
  [6, { color: "yellow", kind: 2 }],
  [100, { color: "any", kind: 0 }],
  [101, { color: "all", kind: 1 }],
  [anyRed, { color: "red", kind: 0 }],
  [anyBlue, { color: "blue", kind: 0 }],
  [anyYellow, { color: "yellow", kind: 0 }],
  [132, { color: "red", kind: 0 }],
  [133, { color: "blue", kind: 0 }],
  [134, { color: "yellow", kind: 0 }],
  [229, { color: "all", kind: 0 }],
]);

function door(
  kind: string,
  tag: number,
  speed: number,
  delay: number,
  lock: number,
  light: number,
) {
  const key = keyLocks.get(lock);
  if (!key) return null;
  const waits = kind === "raise" || kind === "close-wait-open";
  return move(
    `door:${kind}:${key.color}`,
    tag,
    { speed, ...(waits ? { delay } : {}), key: key.kind },
    light,
  );
}

const boomOctics = new Map([
  [8, 35],
  [24, 105],
  [34, 150],
  [38, 165],
  [69, 300],
  [80, 350],
  [240, 1050],
]);

function ticsOfOctics(octics: number) {
  return boomOctics.get(octics) ?? Math.round((octics * 35) / 8);
}

function floorKeepsMoving(mode: number) {
  return mode === 1 || mode === 3 ? 1 : 0;
}

function genericPlane(surface: "floor" | "ceiling", targets: string[]): Read {
  return ([tag, speed, height, target, flags]) => {
    const change = flags & 3;
    if (target === 0 && height === 0 && change && surface === "floor") {
      return move("floor:transfer", tag, { change, model: (flags >> 2) & 1 });
    }
    const named = target === 0 ? "by" : targets[target - 1];
    if (!named) return null;
    return plane(surface, named, Boolean(flags & 8), tag, {
      speed,
      height,
      change,
      model: (flags >> 2) & 1,
      damage: flags & 16 ? crushDamage : 0,
    });
  };
}

function plane(
  surface: "floor" | "ceiling",
  target: string,
  isUp: boolean,
  tag: number,
  { speed, height = 0, offset = 0, change = 0, model = 0, ...crush }: PlaneMove,
) {
  return move(`${surface}:${target}:${isUp ? "up" : "down"}`, tag, {
    speed,
    height: target === "by" ? height : 0,
    offset,
    change,
    model: change ? model : 0,
    damage: crush.damage ?? 0,
    stops: crush.stops ?? 0,
    keepsMoving: crush.keepsMoving ?? 0,
  });
}

function ceilingStops(mode: number) {
  return mode === 2 ? 1 : 0;
}

function lift(
  target: string,
  tag: number,
  speed: number,
  delay: number,
  lip: number,
  sound = 0,
) {
  return move(`lift:${target}`, tag, {
    speed,
    delay,
    lip,
    sound: sound ? 1 : 0,
  });
}

function stairs(isUp: boolean, tag: number, stair: StairMove) {
  return move(`stairs:${isUp ? "up" : "down"}`, tag, {
    speed: stair.speed,
    step: stair.step,
    stepDelay: stair.stepDelay ?? 0,
    reset: stair.reset,
    ignoresTextures: stair.ignoresTextures ? 1 : 0,
    crushes: stair.crushes ? 1 : 0,
  });
}

function modeCrusher(
  tag: number,
  speed: number,
  returnSpeed: number,
  offset: number,
  isSilent: boolean,
  damage: number,
  mode: number,
) {
  return crusher(tag, {
    speed,
    returnSpeed,
    offset,
    isSilent,
    damage,
    stops: mode === 2,
    slows: mode === 3 || (mode === 0 && speed === 8),
  });
}

function crusher(tag: number, crush: CrusherMove) {
  return move("crusher", tag, {
    speed: crush.speed,
    returnSpeed: crush.returnSpeed,
    offset: crush.offset,
    sound: crush.isSilent ? 1 : 0,
    damage: crush.damage,
    stops: crush.stops ? 1 : 0,
    slows: crush.slows ? 1 : 0,
  });
}

function genericCrusher(offset: number, isHexen: boolean): Read {
  return ([tag, speed, returnSpeed, silent, damage]) =>
    crusher(tag, {
      speed,
      returnSpeed,
      offset,
      isSilent: Boolean(silent),
      damage,
      stops: isHexen,
      slows: !isHexen && speed <= 16,
    });
}

function scrollParts(flags: number) {
  return flags === 0 || flags > 7 ? 7 : flags;
}

function scroller(surface: string, tag: number, bits: number, type = "") {
  if (!(bits & 4) || bits > 7 || (bits & 3) === 3) return null;
  return move(`scroll:${surface}:${bits & 3}${type}`, tag);
}

const trig = {
  W1: ["walk", false],
  WR: ["walk", true],
  S1: ["use", false],
  SR: ["use", true],
  G1: ["shoot", false],
  GR: ["shoot", true],
  P1: ["use", false],
  PR: ["use", true],
  M1: ["monster-walk", false],
  MR: ["monster-walk", true],
  "--": ["none", false],
} as const satisfies Record<string, readonly [HexenTrigger, boolean]>;

type TriggerCode = keyof typeof trig;

export const hexenTranslations: Translation[] = [
  ...rows(
    "Door_Raise",
    ["tag", doorSpeed.slow, doorWait, 0],
    [
      ["SR", 63],
      ["S1", 29],
      ["WR", 90],
      ["W1", 4],
    ],
  ),
  ...rows("Door_Raise", manualArgs([0, doorSpeed.slow, doorWait, 0]), [
    ["PR", 1],
  ]),
  ...rows(
    "Door_Raise",
    ["tag", doorSpeed.fast, doorWait, 0],
    [
      ["SR", 114],
      ["S1", 111],
      ["WR", 105],
      ["W1", 108],
    ],
  ),
  ...rows("Door_Raise", manualArgs([0, doorSpeed.fast, doorWait, 0]), [
    ["PR", 117],
  ]),
  ...rows(
    "Door_Open",
    ["tag", doorSpeed.slow, 0],
    [
      ["SR", 61],
      ["S1", 103],
      ["WR", 86],
      ["W1", 2],
      ["GR", 46],
    ],
  ),
  ...rows("Door_Open", manualArgs([0, doorSpeed.slow, 0]), [["P1", 31]]),
  ...rows(
    "Door_Open",
    ["tag", doorSpeed.fast, 0],
    [
      ["SR", 115],
      ["S1", 112],
      ["WR", 106],
      ["W1", 109],
    ],
  ),
  ...rows("Door_Open", manualArgs([0, doorSpeed.fast, 0]), [["P1", 118]]),
  ...rows(
    "Door_Close",
    ["tag", doorSpeed.slow, 0],
    [
      ["SR", 42],
      ["S1", 50],
      ["WR", 75],
      ["W1", 3],
    ],
  ),
  ...rows(
    "Door_Close",
    ["tag", doorSpeed.fast, 0],
    [
      ["SR", 116],
      ["S1", 113],
      ["WR", 107],
      ["W1", 110],
    ],
  ),
  ...rows(
    "Door_CloseWaitOpen",
    ["tag", doorSpeed.slow, doorCloseWait, 0],
    [
      ["SR", 196],
      ["S1", 175],
      ["WR", 76],
      ["W1", 16],
    ],
  ),
  ...[
    [anyBlue, 26, 32, 99, 133],
    [anyRed, 28, 33, 134, 135],
    [anyYellow, 27, 34, 136, 137],
  ].flatMap(([lock, raise, open, switchRepeat, switchOnce]) => [
    ...rows(
      "Door_LockedRaise",
      manualArgs([0, doorSpeed.slow, doorWait, lock, 0]),
      [["PR", raise]],
    ),
    ...rows("Door_LockedRaise", manualArgs([0, doorSpeed.slow, 0, lock, 0]), [
      ["P1", open],
    ]),
    ...rows(
      "Door_LockedRaise",
      ["tag", doorSpeed.fast, 0, lock, 0],
      [
        ["SR", switchRepeat],
        ["S1", switchOnce],
      ],
    ),
  ]),
  ...rows(
    "Floor_LowerToLowest",
    ["tag", floorSpeed.slow],
    [
      ["SR", 60],
      ["S1", 23],
      ["WR", 82],
      ["W1", 38],
    ],
  ),
  ...rows(
    "Generic_Floor",
    ["tag", floorSpeed.slow, 0, 2, 3 | 4],
    [
      ["SR", 177],
      ["S1", 159],
      ["WR", 84],
      ["W1", 37],
    ],
  ),
  ...rows(
    "Floor_RaiseToNearest",
    ["tag", floorSpeed.slow],
    [
      ["SR", 69],
      ["S1", 18],
      ["WR", 128],
      ["W1", 119],
    ],
  ),
  ...rows(
    "Floor_RaiseToNearest",
    ["tag", floorSpeed.fast],
    [
      ["SR", 132],
      ["S1", 131],
      ["WR", 129],
      ["W1", 130],
    ],
  ),
  ...rows(
    "Floor_LowerToNearest",
    ["tag", floorSpeed.slow],
    [
      ["SR", 222],
      ["S1", 221],
      ["WR", 220],
      ["W1", 219],
    ],
  ),
  ...rows(
    "Floor_RaiseToLowestCeiling",
    ["tag", floorSpeed.slow],
    [
      ["SR", 64],
      ["S1", 101],
      ["WR", 91],
      ["W1", 5],
      ["G1", 24],
    ],
  ),
  ...rows(
    "Floor_RaiseAndCrushDoom",
    ["tag", floorSpeed.slow, crushDamage, 0],
    [
      ["SR", 65],
      ["S1", 55],
      ["WR", 94],
      ["W1", 56],
    ],
  ),
  ...rows(
    "Floor_LowerToHighest",
    ["tag", floorSpeed.slow, 128, null],
    [
      ["SR", 45],
      ["S1", 102],
      ["WR", 83],
      ["W1", 19],
    ],
  ),
  ...rows(
    "Floor_LowerToHighest",
    ["tag", floorSpeed.fast, 128 + 8, null],
    [
      ["SR", 70],
      ["S1", 71],
      ["WR", 98],
      ["W1", 36],
    ],
  ),
  ...rows(
    "Floor_RaiseByValue",
    ["tag", floorSpeed.slow, 24],
    [
      ["SR", 180],
      ["S1", 161],
      ["WR", 92],
      ["W1", 58],
    ],
  ),
  ...rows(
    "Floor_RaiseByValueTxTy",
    ["tag", floorSpeed.slow, 24],
    [
      ["SR", 179],
      ["S1", 160],
      ["WR", 93],
      ["W1", 59],
    ],
  ),
  ...rows(
    "Floor_RaiseByTexture",
    ["tag", floorSpeed.slow],
    [
      ["SR", 176],
      ["S1", 158],
      ["WR", 96],
      ["W1", 30],
    ],
  ),
  ...rows(
    "Floor_RaiseByValue",
    ["tag", floorSpeed.slow, 512],
    [
      ["SR", 178],
      ["S1", 140],
      ["WR", 147],
      ["W1", 142],
    ],
  ),
  ...rows(
    "Floor_TransferTrigger",
    ["tag"],
    [
      ["SR", 190],
      ["S1", 189],
      ["WR", 154],
      ["W1", 153],
    ],
  ),
  ...rows(
    "Floor_TransferNumeric",
    ["tag"],
    [
      ["SR", 78],
      ["S1", 241],
      ["WR", 240],
      ["W1", 239],
    ],
  ),
  ...rows(
    "Ceiling_LowerToFloor",
    ["tag", ceilingSpeed.fast],
    [
      ["SR", 43],
      ["S1", 41],
      ["WR", 152],
      ["W1", 145],
    ],
  ),
  ...rows(
    "Ceiling_RaiseToHighest",
    ["tag", ceilingSpeed.slow, 0],
    [
      ["SR", 186],
      ["S1", 166],
      ["WR", 151],
      ["W1", 40],
    ],
  ),
  ...rows(
    "Ceiling_LowerAndCrushDist",
    ["tag", ceilingSpeed.slow, 0, 8, 0],
    [
      ["SR", 187],
      ["S1", 167],
      ["WR", 72],
      ["W1", 44],
    ],
  ),
  ...rows(
    "Ceiling_LowerToLowest",
    ["tag", ceilingSpeed.slow],
    [
      ["SR", 205],
      ["S1", 203],
      ["WR", 201],
      ["W1", 199],
    ],
  ),
  ...rows(
    "Ceiling_LowerToHighestFloor",
    ["tag", ceilingSpeed.slow],
    [
      ["SR", 206],
      ["S1", 204],
      ["WR", 202],
      ["W1", 200],
    ],
  ),
  ...rows(
    "Plat_UpByValueStayTx",
    ["tag", raiseAndChangeSpeed, 24 / 8],
    [
      ["SR", 66],
      ["S1", 15],
      ["WR", 148],
      ["W1", 143],
    ],
  ),
  ...rows(
    "Plat_UpByValueStayTx",
    ["tag", raiseAndChangeSpeed, 32 / 8],
    [
      ["SR", 67],
      ["S1", 14],
      ["WR", 149],
      ["W1", 144],
    ],
  ),
  ...rows(
    "Plat_RaiseAndStayTx0",
    ["tag", raiseAndChangeSpeed, 0],
    [
      ["SR", 68],
      ["S1", 20],
      ["WR", 95],
      ["W1", 22],
      ["G1", 47],
    ],
  ),
  ...rows(
    "Plat_PerpetualRaiseLip",
    ["tag", perpetualSpeed, liftWait, 0],
    [
      ["SR", 181],
      ["S1", 162],
      ["WR", 87],
      ["W1", 53],
    ],
  ),
  ...rows(
    "Plat_Stop",
    ["tag"],
    [
      ["SR", 182],
      ["S1", 163],
      ["WR", 89],
      ["W1", 54],
    ],
  ),
  ...rows(
    "Plat_DownWaitUpStayLip",
    ["tag", liftSpeed.slow, liftWait, 0, 0],
    [
      ["SR", 62],
      ["S1", 21],
      ["WR", 88],
      ["W1", 10],
    ],
  ),
  ...rows(
    "Plat_DownWaitUpStayLip",
    ["tag", liftSpeed.fast, liftWait, 0, 0],
    [
      ["SR", 123],
      ["S1", 122],
      ["WR", 120],
      ["W1", 121],
    ],
  ),
  ...rows(
    "Plat_ToggleCeiling",
    ["tag"],
    [
      ["SR", 211],
      ["WR", 212],
    ],
  ),
  ...rows(
    "Ceiling_CrushAndRaiseDist",
    ["tag", 8, ceilingSpeed.slow, crushDamage, 0],
    [
      ["SR", 184],
      ["S1", 49],
      ["WR", 73],
      ["W1", 25],
    ],
  ),
  ...rows(
    "Ceiling_CrushAndRaiseDist",
    ["tag", 8, ceilingSpeed.fast, crushDamage, 0],
    [
      ["SR", 183],
      ["S1", 164],
      ["WR", 77],
      ["W1", 6],
    ],
  ),
  ...rows(
    "Ceiling_CrushAndRaiseSilentDist",
    ["tag", 8, ceilingSpeed.slow, crushDamage, 0],
    [
      ["SR", 185],
      ["S1", 165],
      ["WR", 150],
      ["W1", 141],
    ],
  ),
  ...rows(
    "Ceiling_CrushStop",
    ["tag", 0],
    [
      ["SR", 188],
      ["S1", 168],
      ["WR", 74],
      ["W1", 57],
    ],
  ),
  ...rows(
    "Stairs_BuildUpDoom",
    ["tag", stairSpeed.slow, 8, 0, 0],
    [
      ["SR", 258],
      ["S1", 7],
      ["WR", 256],
      ["W1", 8],
    ],
  ),
  ...rows(
    "Stairs_BuildUpDoom",
    ["tag", stairSpeed.fast, 16, 0, 0],
    [
      ["SR", 259],
      ["WR", 257],
    ],
  ),
  ...rows(
    "Stairs_BuildUpDoomCrush",
    ["tag", stairSpeed.fast, 16, 0, 0],
    [
      ["S1", 127],
      ["W1", 100],
    ],
  ),
  ...rows(
    "Elevator_RaiseToNearest",
    ["tag", floorSpeed.fast],
    [
      ["SR", 230],
      ["S1", 229],
      ["WR", 228],
      ["W1", 227],
    ],
  ),
  ...rows(
    "Elevator_LowerToNearest",
    ["tag", floorSpeed.fast],
    [
      ["SR", 234],
      ["S1", 233],
      ["WR", 232],
      ["W1", 231],
    ],
  ),
  ...rows(
    "Elevator_MoveToFloor",
    ["tag", floorSpeed.fast],
    [
      ["SR", 238],
      ["S1", 237],
      ["WR", 236],
      ["W1", 235],
    ],
  ),
  ...rows(
    "Light_ChangeToValue",
    ["tag", 35],
    [
      ["SR", 139],
      ["S1", 170],
      ["WR", 79],
      ["W1", 35],
    ],
  ),
  ...rows(
    "Light_ChangeToValue",
    ["tag", 255],
    [
      ["SR", 138],
      ["S1", 171],
      ["WR", 81],
      ["W1", 13],
    ],
  ),
  ...rows(
    "Light_MaxNeighbor",
    ["tag"],
    [
      ["SR", 192],
      ["S1", 169],
      ["WR", 80],
      ["W1", 12],
    ],
  ),
  ...rows(
    "Light_MinNeighbor",
    ["tag"],
    [
      ["SR", 194],
      ["S1", 173],
      ["WR", 157],
      ["W1", 104],
    ],
  ),
  ...rows(
    "Light_StrobeDoom",
    ["tag", blinkTics.bright, blinkTics.dark],
    [
      ["SR", 193],
      ["S1", 172],
      ["WR", 156],
      ["W1", 17],
    ],
  ),
  ...rows(
    "Exit_Normal",
    [0],
    [
      ["S1", 11],
      ["W1", 52],
      ["G1", 197],
    ],
  ),
  ...rows(
    "Exit_Secret",
    [0],
    [
      ["S1", 51],
      ["W1", 124],
      ["G1", 198],
    ],
  ),
  ...rows(
    "Teleport",
    [0, "tag", 0],
    [
      ["SR", 195],
      ["S1", 174],
      ["WR", 97],
      ["W1", 39],
      ["MR", 126],
      ["M1", 125],
    ],
  ),
  ...rows(
    "Teleport_NoFog",
    [0, 1, "tag", 0],
    [
      ["MR", 269],
      ["M1", 268],
    ],
  ),
  ...rows(
    "Teleport_NoFog",
    [0, 2, "tag", 0],
    [
      ["SR", 210],
      ["S1", 209],
      ["WR", 208],
      ["W1", 207],
    ],
  ),
  ...rows(
    "Teleport_Line",
    [null, "tag", 0],
    [
      ["WR", 244],
      ["W1", 243],
      ["MR", 267],
      ["M1", 266],
    ],
  ),
  ...rows(
    "Teleport_Line",
    [null, "tag", 1],
    [
      ["WR", 263],
      ["W1", 262],
      ["MR", 265],
      ["M1", 264],
    ],
  ),
  ...rows(
    "Floor_Donut",
    ["tag", null, null],
    [
      ["SR", 191],
      ["S1", 9],
      ["WR", 155],
      ["W1", 146],
    ],
  ),
  ...rows("Scroll_Texture_Left", [scrollSpeed, 0], [["--", 48]]),
  ...rows("Scroll_Texture_Right", [scrollSpeed, 0], [["--", 85]]),
  ...rows("Scroll_Texture_Offsets", [0], [["--", 255]]),
  ...[
    [0, 250, 251, 252, 253, 254],
    [1, 245, 246, 247, 248, 249],
    [2, 214, 215, 216, 217, 218],
  ].flatMap(([mode, ceiling, floor, carry, both, wall]) => [
    ...rows(
      "Scroll_Ceiling",
      ["tag", 4 | mode, null, null, null],
      [["--", ceiling]],
    ),
    ...[floor, carry, both].flatMap((doom, type) =>
      rows("Scroll_Floor", ["tag", 4 | mode, type, null, null], [["--", doom]]),
    ),
    ...rows("Scroll_Texture_Model", ["tag", mode], [["--", wall]]),
  ]),
  ...rows("Transfer_FloorLight", ["tag"], [["--", 213]]),
  ...rows("Transfer_CeilingLight", ["tag"], [["--", 261]]),
  ...rows("Transfer_Heights", ["tag", 0], [["--", 242]]),
  ...rows("TranslucentLine", ["tag", null, 0], [["--", 260]]),
  ...rows("Sector_SetFriction", ["tag", 0], [["--", 223]]),
  ...rows("Sector_SetWind", ["tag", null, null, 1], [["--", 224]]),
  ...rows("Sector_SetCurrent", ["tag", null, null, 1], [["--", 225]]),
  ...rows("PointPush_SetForce", ["tag", 0, null, 1], [["--", 226]]),
].toSorted(([a], [b]) => a - b);

function rows(
  name: string,
  args: Arg[],
  doomTypes: [TriggerCode, number][],
): Translation[] {
  return doomTypes.map(([code, doom]) => {
    const [trigger, repeat] = trig[code];
    return [doom, trigger, repeat, special(name), args];
  });
}

function manualArgs(args: Arg[]): Arg[] {
  return args.map((arg, index) =>
    index === 0 ? 0 : index === args.length - 1 ? "tag" : arg,
  );
}

const monsterTypes = new Set([
  1, 4, 46, 10, 88, 39, 97, 125, 126, 207, 208, 243, 244, 262, 263, 264, 265,
  266, 267, 268, 269,
]);

type TagRole = "target" | "light" | "line";

interface Candidate {
  special: number;
  trigger: HexenTrigger;
  repeat: boolean;
  monsters: boolean;
  isGeneralized: boolean;
  role: TagRole;
  move: Move;
}

const placeholder = 0x10000;

const doomCandidates = new Map<string, Candidate[]>();
for (const [doom, trigger, repeat, hexen, args] of hexenTranslations) {
  const read = defined(readers.get(hexen));
  const move = defined(
    read(
      args.map((arg) => (arg === "tag" ? placeholder : (arg ?? 0))),
      0,
    ),
  );
  const role: TagRole =
    move.target === placeholder
      ? "target"
      : move.light === placeholder
        ? "light"
        : "line";
  const candidates = doomCandidates.get(move.kind) ?? [];
  candidates.push({
    special: doom,
    trigger,
    repeat,
    monsters: monsterTypes.has(doom),
    isGeneralized: false,
    role,
    move,
  });
  doomCandidates.set(move.kind, candidates);
}

export function hexenSpecialName(special: number) {
  if (acsSpecials.has(special)) return "ACS scripts";
  return hexenSpecialNames[special] ?? `Hexen special ${special}`;
}

const acsSpecials = new Set(
  [
    "ACS_Execute",
    "ACS_Suspend",
    "ACS_Terminate",
    "ACS_LockedExecute",
    "ACS_ExecuteWithResult",
    "ACS_LockedExecuteDoor",
    "ACS_ExecuteAlways",
  ].map(special),
);

const genericSpecials = new Set(
  [
    "Generic_Floor",
    "Generic_Ceiling",
    "Generic_Door",
    "Generic_Lift",
    "Generic_Stairs",
    "Generic_Crusher",
    "Generic_Crusher2",
    "Generic_CrusherDist",
  ].map(special),
);

interface Match {
  candidate: Candidate;
  tag: number;
  changes: ActionChange[];
  cost: number[];
}

export function doomActionFor(given: HexenAction): DoomAction | null {
  const read = readers.get(given.special);
  const args = [0, 1, 2, 3, 4].map((index) => given.args[index] ?? 0);
  const move = read?.(args, given.id);
  if (!move) return null;
  const candidates = [
    ...(doomCandidates.get(move.kind) ?? []),
    ...(genericSpecials.has(given.special)
      ? generalizedCandidates(given, move)
      : []),
  ];
  let best: Match | null = null;
  for (const candidate of candidates) {
    const match = matchOf(given, move, candidate);
    if (match && (!best || isCheaper(match.cost, best.cost))) best = match;
  }
  return best
    ? {
        special: best.candidate.special,
        tag: best.tag,
        changes: orderedChanges(best.changes),
      }
    : null;
}

export function orderedChanges(changes: Iterable<ActionChange>) {
  const set = new Set(changes);
  return actionChanges.filter((change) => set.has(change));
}

function move(
  kind: string,
  target: number,
  values: Record<string, number> = {},
  light = 0,
): Move {
  return { kind, target, light, values };
}

function isCheaper(cost: number[], than: number[]) {
  for (const [index, value] of cost.entries()) {
    if (value !== than[index]) return value < than[index];
  }
  return false;
}

const measuredFields = new Set([
  "speed",
  "returnSpeed",
  "delay",
  "height",
  "offset",
  "lip",
  "step",
  "stepDelay",
  "damage",
  "level",
  "bright",
  "dark",
]);

function matchOf(
  given: HexenAction,
  move: Move,
  candidate: Candidate,
): Match | null {
  const changes: ActionChange[] = [];
  let triggerCost = 0;
  let repeatCost = 0;
  if (candidate.trigger !== "none") {
    if (given.trigger === "none") return null;
    if (given.trigger !== candidate.trigger) {
      const isMonsterWalk =
        given.trigger === "monster-walk" &&
        candidate.trigger === "walk" &&
        candidate.monsters;
      if (!isMonsterWalk) return null;
      changes.push("trigger");
      triggerCost = 1;
    }
    if (given.repeat !== candidate.repeat) {
      changes.push("repeat");
      repeatCost = 1;
    }
    if (given.monsters && !candidate.monsters) changes.push("monsters");
  }
  const tag = tagOf(given, move, candidate);
  if (tag === null) return null;
  if (candidate.role !== "light" && move.light !== candidate.move.light) {
    changes.push("light");
  }
  let distance = 0;
  for (const [field, value] of Object.entries(move.values)) {
    const other = candidate.move.values[field];
    if (other === undefined || other === value) continue;
    changes.push(changeOf(field, value, other));
    if (measuredFields.has(field)) {
      distance += Math.abs(value - other) / Math.max(value, other, 1);
    }
  }
  return {
    candidate,
    tag,
    changes,
    cost: [
      triggerCost,
      repeatCost,
      new Set(changes).size,
      distance,
      candidate.monsters && !given.monsters ? 1 : 0,
      candidate.isGeneralized ? 1 : 0,
    ],
  };
}

const thisLineKinds = new Set(["translucent"]);

function tagOf(given: HexenAction, move: Move, candidate: Candidate) {
  switch (candidate.role) {
    case "target":
      return move.target || thisLineKinds.has(move.kind) ? move.target : null;
    case "light":
      return move.target === 0 ? move.light : null;
    case "line":
      return move.target === candidate.move.target ? given.id : null;
  }
}

const fieldChanges: Record<string, ActionChange> = {
  speed: "speed",
  returnSpeed: "speed",
  delay: "delay",
  key: "key",
  height: "height",
  offset: "where it stops",
  lip: "where it stops",
  ignoresTextures: "where it stops",
  step: "step",
  reset: "stairs reset",
  stepDelay: "timing",
  crushes: "crushing",
  slows: "crushing",
  stops: "stopping",
  keepsMoving: "stopping",
  change: "texture",
  model: "texture",
  lockout: "floor lock",
  level: "light",
  keepsLight: "light",
  bright: "timing",
  dark: "timing",
  sound: "sound",
  fog: "fog",
  flip: "angle",
  keepsHeight: "height",
  spot: "start spot",
  parts: "which parts scroll",
  additive: "blending",
};

const boomAngles = new Set([2, 3]);

function changeOf(field: string, value: number, other: number): ActionChange {
  if (field === "damage") return value && other ? "damage" : "crushing";
  if (field === "angle") {
    return boomAngles.has(value) && boomAngles.has(other)
      ? "Boom bug"
      : "angle";
  }
  return defined(fieldChanges[field]);
}

const planeSpeeds = [8, 16, 32, 64];
const doorSpeeds = [16, 32, 64, 128];
const doorDelays = [35, 150, 300, 1050];
const liftSpeeds = [8, 16, 32, 64];
const liftDelays = [35, 105, 165, 350];
const stairSpeeds = [2, 4, 16, 32];
const stairSteps = [4, 8, 16, 24];
const crusherSpeeds = [8, 16, 32, 64];
const boomHeights = [24, 32];

type BoomValues = Record<string, number>;

interface Generalized {
  class: GeneralizedClass;
  values: BoomValues;
}

function generalizedCandidates(given: HexenAction, move: Move): Candidate[] {
  const encoded = boomValues(move);
  if (!encoded) return [];
  const monsters = given.monsters || given.trigger === "monster-walk";
  const trigger = boomTrigger(given, move);
  if (trigger === null) return [];
  const kind = defined(generalizedClass(encoded.class));
  const values: BoomValues = {
    ...encoded.values,
    trigger,
    ...(monsters ? { monsters: 1 } : {}),
  };
  const boom = kind.fields.reduce(
    (built, field) =>
      values[field.id] === undefined ||
      (field.when && !field.when(withField(built, field, values[field.id])))
        ? built
        : withField(built, field, values[field.id]),
    kind.base,
  );
  const decoded = decodeGeneralized(boom, move);
  return decoded ? [decoded] : [];
}

function boomTrigger(given: HexenAction, move: Move) {
  const repeat = given.repeat ? 1 : 0;
  const isManual = move.target === 0;
  switch (given.trigger) {
    case "walk":
    case "monster-walk":
      return isManual ? null : repeat;
    case "use":
      return (isManual ? 6 : 2) | repeat;
    case "shoot":
      return isManual ? null : 4 | repeat;
    case "none":
      return null;
  }
}

function boomValues(move: Move): Generalized | null {
  const [group, target, direction] = move.kind.split(":");
  const values = move.values;
  switch (group) {
    case "floor":
    case "ceiling": {
      const targets = group === "floor" ? floorTargets : ceilingTargets;
      const index =
        target === "by"
          ? 6 + nearest(boomHeights, values.height)
          : targets.indexOf(target);
      if (index < 0) return null;
      return {
        class: group,
        values: {
          speed: nearest(planeSpeeds, values.speed),
          direction: direction === "up" ? 1 : 0,
          target: index,
          change: values.change,
          ...(values.change ? { model: values.model } : {}),
          crush: values.damage ? 1 : 0,
        },
      };
    }
    case "door": {
      const speed = nearest(doorSpeeds, values.speed);
      if (direction === "none") {
        return {
          class: "door",
          values: {
            speed,
            kind: doorKinds.indexOf(target),
            delay: nearest(doorDelays, values.delay ?? doorWait),
          },
        };
      }
      const lock = lockedField(direction, values.key);
      if (target !== "raise" && target !== "open") return null;
      return {
        class: "locked",
        values: { speed, kind: target === "raise" ? 0 : 1, ...lock },
      };
    }
    case "lift":
      return liftTargets.includes(target)
        ? {
            class: "lift",
            values: {
              speed: nearest(liftSpeeds, values.speed),
              target: liftTargets.indexOf(target),
              delay: nearest(liftDelays, values.delay),
            },
          }
        : null;
    case "stairs":
      return {
        class: "stairs",
        values: {
          speed: nearest(stairSpeeds, values.speed),
          step: nearest(stairSteps, values.step),
          direction: target === "up" ? 1 : 0,
          ignore: values.ignoresTextures,
        },
      };
    case "crusher":
      return target === undefined
        ? {
            class: "crusher",
            values: {
              speed: nearest(crusherSpeeds, values.speed),
              silent: values.sound,
            },
          }
        : null;
    default:
      return null;
  }
}

function nearest(options: number[], value: number) {
  let best = 0;
  for (const [index, option] of options.entries()) {
    const distance = Math.abs(option - value) / Math.max(option, value, 1);
    const bestDistance =
      Math.abs(options[best] - value) / Math.max(options[best], value, 1);
    if (distance < bestDistance) best = index;
  }
  return best;
}

const keyColors = ["red", "blue", "yellow"];

function lockedField(color: string, kind: number) {
  if (color === "any") return { key: 0, skulls: 1 };
  if (color === "all") return { key: 7, skulls: kind === 0 ? 1 : 0 };
  const card = keyColors.indexOf(color) + 1;
  return kind === 2
    ? { key: card + 3, skulls: 0 }
    : { key: card, skulls: kind === 0 ? 1 : 0 };
}

function decodeGeneralized(boom: number, given: Move): Candidate | null {
  const kind = defined(generalizedKind(boom));
  const value = (id: string) => {
    const field = defined(kind.fields.find((each) => each.id === id));
    return fieldValue(boom, field);
  };
  const trigger = value("trigger");
  const isManual = trigger >= 6;
  const isDoor = kind.class === "door" || kind.class === "locked";
  const target = isManual ? 0 : given.target;
  const light = isManual && isDoor ? given.light : 0;
  const move = decodedMove(kind.class, value, target, light);
  if (!move) return null;
  const monsterField = kind.fields.find(
    (field: BoomField) =>
      field.id === "monsters" && (!field.when || field.when(boom)),
  );
  return {
    special: boom,
    trigger: (["walk", "use", "shoot", "use"] as const)[trigger >> 1],
    repeat: Boolean(trigger & 1),
    monsters: monsterField ? fieldValue(boom, monsterField) === 1 : false,
    isGeneralized: true,
    role: isManual ? (isDoor ? "light" : "line") : "target",
    move,
  };
}

function decodedMove(
  boomClass: GeneralizedClass,
  value: (id: string) => number,
  target: number,
  light: number,
): Move | null {
  switch (boomClass) {
    case "floor":
    case "ceiling": {
      const targets = boomClass === "floor" ? floorTargets : ceilingTargets;
      const index = value("target");
      const change = value("change");
      return plane(
        boomClass,
        index >= 6 ? "by" : defined(targets[index]),
        value("direction") === 1,
        target,
        {
          speed: defined(planeSpeeds[value("speed")]),
          height: index >= 6 ? defined(boomHeights[index - 6]) : 0,
          change,
          model: change ? value("model") : 0,
          damage: value("crush") ? crushDamage : 0,
        },
      );
    }
    case "door":
      return door(
        defined(doorKinds[value("kind")]),
        target,
        defined(doorSpeeds[value("speed")]),
        defined(doorDelays[value("delay")]),
        0,
        light,
      );
    case "locked":
      return door(
        value("kind") === 0 ? "raise" : "open",
        target,
        defined(doorSpeeds[value("speed")]),
        doorWait,
        lockOfLocked(value("key"), value("skulls") === 1),
        light,
      );
    case "lift":
      return lift(
        defined(liftTargets[value("target")]),
        target,
        defined(liftSpeeds[value("speed")]),
        defined(liftDelays[value("delay")]),
        0,
      );
    case "stairs":
      return stairs(value("direction") === 1, target, {
        speed: defined(stairSpeeds[value("speed")]),
        step: defined(stairSteps[value("step")]),
        reset: 0,
        ignoresTextures: value("ignore") === 1,
      });
    case "crusher": {
      const speedIndex = value("speed");
      const speed = defined(crusherSpeeds[speedIndex]);
      return crusher(target, {
        speed,
        returnSpeed: speed,
        offset: 8,
        isSilent: value("silent") === 1,
        damage: crushDamage,
        stops: false,
        slows: speedIndex <= 1,
      });
    }
  }
}

function lockOfLocked(key: number, isEither: boolean) {
  if (key === 0) return 100;
  if (key === 7) return isEither ? 229 : 101;
  return isEither ? anyRed + ((key - 1) % 3) : key;
}

const doomSectorTypes = new Map([
  [0, 0],
  [65, 1],
  [66, 2],
  [67, 3],
  [68, 4],
  [69, 5],
  [71, 7],
  [72, 8],
  [74, 10],
  [75, 11],
  [76, 12],
  [77, 13],
  [78, 14],
  [80, 16],
  [81, 17],
]);

const hexenSectorFlags = 0x1f00;

export function doomSectorSpecialFor(special: number) {
  const type = doomSectorTypes.get(special & 0xff);
  if (type === undefined || special & ~(0xff | hexenSectorFlags)) return null;
  const boom = type | ((special & hexenSectorFlags) >> 3);
  return encodeSectorSpecial(decodeSectorSpecial(boom));
}

function special(name: string) {
  return defined(specialNumbers.get(name));
}

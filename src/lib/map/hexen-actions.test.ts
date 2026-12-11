import { describe, expect, it } from "vitest";

import { defined } from "@/lib/defined";

import {
  fieldValue,
  generalizedClass,
  generalizedKind,
  generalizedTrigger,
} from "./boom";
import {
  doomActionFor,
  doomSectorSpecialFor,
  type HexenAction,
  hexenSpecialName,
  hexenTranslations,
  type HexenTrigger,
  orderedChanges,
} from "./hexen-actions";

const hexen = {
  Door_Close: 10,
  Door_Open: 11,
  Door_Raise: 12,
  Door_LockedRaise: 13,
  Floor_LowerToLowest: 21,
  Floor_RaiseToNearest: 25,
  Floor_RaiseAndCrushDoom: 99,
  Ceiling_CrushAndRaiseA: 196,
  Plat_PerpetualRaiseLip: 207,
  Plat_DownWaitUpStay: 62,
  Polyobj_Move: 4,
  Teleport: 70,
  Teleport_NoFog: 71,
  ACS_Execute: 80,
  Scroll_Texture_Left: 100,
  Light_Flicker: 115,
  Ceiling_CrushAndRaiseSilentDist: 104,
  Ceiling_CrushAndRaiseDist: 168,
  Generic_Crusher2: 169,
  Generic_Floor: 200,
  Generic_Ceiling: 201,
  Generic_Door: 202,
  Generic_Lift: 203,
  Generic_Stairs: 204,
  Generic_Crusher: 205,
  Plat_DownWaitUpStayLip: 206,
  Transfer_Heights: 209,
  Teleport_Line: 215,
  Sector_SetFriction: 219,
  Scroll_Floor: 223,
  Scroll_Ceiling: 224,
  Scroll_Texture_Offsets: 225,
  Plat_ToggleCeiling: 231,
  Light_StrobeDoom: 232,
  Floor_RaiseToLowestCeiling: 238,
  Exit_Normal: 243,
  Exit_Secret: 244,
  Generic_CrusherDist: 284,
};

type Name = keyof typeof hexen;

const doom = (special: number, tag: number, changes: string[] = []) => ({
  special,
  tag,
  changes,
});

describe("Hexen line specials", () => {
  it("bring every Doom special back as itself, with its tag", () => {
    expect(hexenTranslations.map(([special]) => special)).toEqual(
      Array.from({ length: 269 }, (_, index) => index + 1),
    );
    for (const [
      special,
      trigger,
      repeat,
      hexenSpecial,
      args,
    ] of hexenTranslations) {
      const takesTag = args.includes("tag");
      const given: HexenAction = {
        special: hexenSpecial,
        id: takesTag ? 0 : 7,
        args: args.map((arg) => (arg === "tag" ? 7 : (arg ?? 0))),
        trigger,
        repeat,
      };
      expect(doomActionFor(given), `type ${special}`).toEqual(doom(special, 7));
    }
  });

  it("read Doom's documented speeds, waits and keys", () => {
    expect(
      doomActionFor(action("Door_Raise", [3, 16, 150, 0], "use", true)),
    ).toEqual(doom(63, 3));
    expect(
      doomActionFor(action("Door_Raise", [3, 64, 150, 0], "walk")),
    ).toEqual(doom(108, 3));
    expect(
      doomActionFor(
        action("Plat_DownWaitUpStayLip", [3, 64, 105, 0, 0], "use", true),
      ),
    ).toEqual(doom(123, 3));
    expect(
      doomActionFor(action("Plat_PerpetualRaiseLip", [3, 8, 105, 0], "walk")),
    ).toEqual(doom(53, 3));
    expect(
      doomActionFor(action("Light_StrobeDoom", [3, 5, 35], "walk", true)),
    ).toEqual(doom(156, 3));
    expect(
      doomActionFor(
        action("Scroll_Texture_Left", [64, 0], "none", false, { id: 2 }),
      ),
    ).toEqual(doom(48, 2));
  });

  it("open a door by its own sector when it names no tag", () => {
    expect(
      doomActionFor(action("Door_Raise", [0, 16, 150, 0], "use", true)),
    ).toEqual(doom(1, 0));
    expect(
      doomActionFor(action("Door_Raise", [0, 16, 150, 5], "use", true)),
    ).toEqual(doom(1, 5));
    expect(doomActionFor(action("Door_Open", [0, 64, 0], "use"))).toEqual(
      doom(118, 0),
    );
    expect(
      doomActionFor(action("Door_Raise", [5, 16, 150, 6], "use", true)),
    ).toEqual(doom(63, 5, ["light"]));
    expect(
      doomActionFor(action("Door_Raise", [0, 16, 150, 0], "walk")),
    ).toBeNull();
  });

  it("pick the nearest speed and delay and say so", () => {
    expect(
      doomActionFor(action("Door_Raise", [3, 48, 150, 0], "use", true)),
    ).toEqual(doom(114, 3, ["speed"]));
    expect(
      doomActionFor(action("Door_Raise", [3, 30, 100, 0], "use", true)),
    ).toEqual(doom(63, 3, ["speed", "delay"]));
    expect(
      doomActionFor(action("Floor_LowerToLowest", [3, 20], "use", true)),
    ).toEqual(doom(60, 3, ["speed"]));
    expect(
      doomActionFor(action("Floor_RaiseToNearest", [3, 24], "use", true)),
    ).toEqual(doom(132, 3, ["speed"]));
  });

  it("keep a switch once or repeatable, choosing the other only when Doom has no such one", () => {
    expect(
      doomActionFor(action("Floor_LowerToLowest", [3, 32], "use")),
    ).toEqual(doom(23, 3, ["speed"]));
    expect(doomActionFor(action("Plat_ToggleCeiling", [3], "use"))).toEqual(
      doom(211, 3, ["repeat"]),
    );
    expect(doomActionFor(action("Exit_Normal", [0], "shoot", true))).toEqual(
      doom(197, 0, ["repeat"]),
    );
  });

  it("match locked doors by key color, skull or card", () => {
    const locked = (lock: number, tag = 0, speed = 16, delay = 150) =>
      doomActionFor(
        action("Door_LockedRaise", [tag, speed, delay, lock, 0], "use", true),
      );
    expect(locked(130)).toEqual(doom(26, 0));
    expect(locked(133)).toEqual(doom(26, 0));
    expect(locked(129)).toEqual(doom(28, 0));
    expect(locked(131)).toEqual(doom(27, 0));
    expect(locked(2)).toEqual(doom(26, 0, ["key"]));
    expect(locked(4)).toEqual(doom(28, 0, ["key"]));
    expect(locked(131, 5, 64, 0)).toEqual(doom(136, 5));
    expect(locked(100)).toBeNull();
    expect(locked(7)).toBeNull();
  });

  it("read the plain lift and crusher specials as their Doom ones", () => {
    expect(
      doomActionFor(
        action("Plat_DownWaitUpStayLip", [3, 32, 105, 0, 0], "use", true),
      ),
    ).toEqual(doom(62, 3));
    expect(
      doomActionFor(action("Plat_DownWaitUpStay", [3, 32, 105], "use", true)),
    ).toEqual(doom(62, 3, ["where it stops"]));
    expect(
      doomActionFor(
        action("Ceiling_CrushAndRaiseDist", [3, 8, 8, 10, 0], "walk"),
      ),
    ).toEqual(doom(25, 3));
    expect(
      doomActionFor(
        action("Ceiling_CrushAndRaiseDist", [3, 8, 16, 10, 0], "walk", true),
      ),
    ).toEqual(doom(77, 3));
    expect(
      doomActionFor(
        action("Ceiling_CrushAndRaiseSilentDist", [3, 8, 8, 10, 0], "walk"),
      ),
    ).toEqual(doom(141, 3));
    expect(
      doomActionFor(action("Ceiling_CrushAndRaiseA", [3, 8, 8, 10], "walk")),
    ).toEqual(doom(25, 3, ["where it stops"]));
    expect(
      doomActionFor(
        action("Ceiling_CrushAndRaiseDist", [3, 8, 8, 25, 0], "walk"),
      ),
    ).toEqual(doom(25, 3, ["damage"]));
  });

  it("send teleports, exits and shot lines through their own triggers", () => {
    expect(doomActionFor(action("Teleport", [0, 4, 0], "walk"))).toEqual(
      doom(39, 4),
    );
    expect(
      doomActionFor(action("Teleport", [0, 4, 0], "monster-walk")),
    ).toEqual(doom(125, 4));
    expect(
      doomActionFor(action("Teleport", [0, 4, 0], "monster-walk", true)),
    ).toEqual(doom(126, 4));
    expect(doomActionFor(action("Teleport", [0, 4, 1], "walk"))).toEqual(
      doom(39, 4, ["fog"]),
    );
    expect(
      doomActionFor(action("Teleport_NoFog", [0, 1, 4, 0], "monster-walk")),
    ).toEqual(doom(268, 4));
    expect(
      doomActionFor(action("Teleport_NoFog", [0, 2, 4, 0], "walk")),
    ).toEqual(doom(207, 4));
    expect(
      doomActionFor(action("Teleport_NoFog", [0, 3, 4, 0], "walk")),
    ).toEqual(doom(207, 4, ["Boom bug"]));
    expect(
      doomActionFor(action("Teleport_Line", [0, 4, 1], "walk", true)),
    ).toEqual(doom(263, 4));
    expect(doomActionFor(action("Exit_Secret", [0], "shoot"))).toEqual(
      doom(198, 0),
    );
    expect(
      doomActionFor(action("Exit_Normal", [2], "use", false, { id: 9 })),
    ).toEqual(doom(11, 9, ["start spot"]));
    expect(
      doomActionFor(action("Floor_RaiseToLowestCeiling", [3, 8], "shoot")),
    ).toEqual(doom(24, 3));
    expect(
      doomActionFor(action("Door_Open", [3, 16, 0], "shoot", true)),
    ).toEqual(doom(46, 3));
    expect(
      doomActionFor(action("Light_StrobeDoom", [3, 5, 35], "shoot")),
    ).toBeNull();
  });

  it("drop what has no Doom equivalent", () => {
    expect(doomActionFor(action("ACS_Execute", [1, 0], "use"))).toBeNull();
    expect(
      doomActionFor(action("Polyobj_Move", [1, 8, 0, 64], "use")),
    ).toBeNull();
    expect(
      doomActionFor(action("Light_Flicker", [3, 255, 0], "walk")),
    ).toBeNull();
    expect(doomActionFor(action("Teleport", [5, 0, 0], "walk"))).toBeNull();
    expect(
      doomActionFor(action("Floor_LowerToLowest", [3, 8], "none")),
    ).toBeNull();
    expect(
      doomActionFor(action("Sector_SetFriction", [3, 50], "none")),
    ).toBeNull();
    expect(
      doomActionFor(action("Scroll_Floor", [3, 0, 0, 130, 128], "none")),
    ).toBeNull();
    expect(hexenSpecialName(hexen.ACS_Execute)).toBe("ACS scripts");
    expect(hexenSpecialName(hexen.Door_Raise)).toBe("Door_Raise");
    expect(hexenSpecialName(9999)).toBe("Hexen special 9999");
  });
});

describe("Hexen generalized specials", () => {
  it("bring every Boom generalized special back from its documented translation", () => {
    let asDoom = 0;
    for (let boom = 0x2f80; boom < 0x8000; boom += 1) {
      const given = defined(genericFormOf(boom));
      const result = doomActionFor(given);
      expect(result?.changes, `special ${boom}`).toEqual([]);
      const special = defined(result).special;
      if (special === boom) continue;
      if (special > 269) {
        expect(generalizedKind(special)?.class).toBe(
          generalizedKind(boom)?.class,
        );
        expect(doomActionFor(defined(genericFormOf(special)))).toEqual(result);
        continue;
      }
      asDoom += 1;
      const [, trigger, repeat] = defined(
        hexenTranslations.find(([each]) => each === special),
      );
      const { trigger: boomTrigger, repeat: boomRepeat } =
        generalizedTrigger(boom);
      expect([trigger === "walk", repeat]).toEqual([
        boomTrigger === "walk",
        boomRepeat,
      ]);
    }
    expect(asDoom).toBeGreaterThan(0);
    expect(
      doomActionFor(defined(genericFormOf(0x3c00 | 3 | (1 << 8)))),
    ).toEqual(doom(63, 3));
  });

  it("pick the nearest speed, height and wait and say so", () => {
    const floor = defined(generalizedClass("floor"));
    expect(
      doomActionFor(action("Generic_Floor", [3, 12, 40, 0, 0], "walk", true)),
    ).toEqual(
      doom(floor.base | 1 | (1 << 3) | (7 << 7), 3, ["speed", "height"]),
    );
    expect(
      doomActionFor(action("Generic_Door", [3, 40, 2, 100, 0], "use", true)),
    ).toEqual(
      doom(0x3c00 | 3 | (1 << 3) | (2 << 5) | (2 << 8), 3, ["speed", "delay"]),
    );
    expect(
      doomActionFor(action("Generic_Lift", [3, 20, 30, 2, 0], "shoot")),
    ).toEqual(
      doom(0x3400 | 4 | (1 << 3) | (1 << 6) | (1 << 8), 3, ["speed", "delay"]),
    );
  });

  it("use a generalized special over a Doom one when monsters can trigger it", () => {
    const lowest = [3, 8, 0, 2, 0];
    expect(doomActionFor(action("Generic_Floor", lowest, "use"))).toEqual(
      doom(23, 3),
    );
    expect(
      doomActionFor(
        action("Generic_Floor", lowest, "use", false, { monsters: true }),
      ),
    ).toEqual(doom(0x6000 | 2 | (1 << 5) | (1 << 7), 3));
    expect(
      doomActionFor(
        action("Generic_Door", [3, 16, 0, 34, 0], "use", true, {
          monsters: true,
        }),
      ),
    ).toEqual(doom(0x3c00 | 3 | (1 << 7) | (1 << 8), 3));
    expect(
      doomActionFor(
        action("Floor_LowerToLowest", [3, 8], "use", false, { monsters: true }),
      ),
    ).toEqual(doom(23, 3, ["monsters"]));
  });

  it("keep what Boom can't say as the nearest one", () => {
    const crusher = 0x2f80 | 2 | (1 << 3);
    expect(
      doomActionFor(action("Generic_Crusher", [3, 16, 16, 0, 10], "use")),
    ).toEqual(doom(crusher, 3, ["where it stops"]));
    expect(
      doomActionFor(action("Generic_CrusherDist", [3, 16, 16, 0, 25], "use")),
    ).toEqual(doom(crusher, 3, ["damage"]));
    expect(
      doomActionFor(action("Generic_CrusherDist", [3, 16, 8, 0, 10], "use")),
    ).toEqual(doom(49, 3, ["speed"]));
    expect(
      doomActionFor(
        action("Generic_Floor", [3, 8, 0, 2, 3 | 16], "use", false, {
          monsters: true,
        }),
      ),
    ).toEqual(
      doom(0x6000 | 2 | (1 << 7) | (3 << 10) | (1 << 12), 3, ["monsters"]),
    );
  });

  it("say what the nearest one changes", () => {
    expect(
      doomActionFor(action("Generic_Stairs", [3, 6, 12, 1, 30], "use")),
    ).toEqual(
      doom(0x3000 | 2 | (1 << 3) | (2 << 6) | (1 << 8), 3, [
        "speed",
        "step",
        "stairs reset",
      ]),
    );
    expect(
      doomActionFor(action("Generic_Door", [5, 16, 0, 34, 2], "use", true)),
    ).toEqual(doom(0x3800 | 3 | (2 << 6), 5));
    expect(
      doomActionFor(action("Generic_Door", [5, 16, 0, 34, 2], "walk", true)),
    ).toEqual(doom(0x3800 | 1 | (2 << 6), 5));
  });

  it("keep monsters off a line that didn't let them trigger it", () => {
    expect(
      doomActionFor(action("Generic_Lift", [3, 32, 24, 1, 0], "walk")),
    ).toEqual(doom(0x3400 | (2 << 3) | (1 << 6), 3));
    expect(
      doomActionFor(action("Generic_Door", [3, 16, 0, 34, 0], "walk")),
    ).toEqual(doom(0x3c00 | (1 << 8), 3));
    expect(doomActionFor(action("Floor_LowerToLowest", [3, 8], "use"))).toEqual(
      doom(23, 3),
    );
  });

  it("leave monsters out of the changes when Doom lets them trigger it too", () => {
    expect(
      doomActionFor(
        action("Generic_Door", [0, 16, 0, 34, 0], "use", true, {
          monsters: true,
        }),
      ),
    ).toEqual(doom(1, 0));
    expect(
      doomActionFor(
        action("Generic_Lift", [3, 32, 24, 1, 0], "walk", false, {
          monsters: true,
        }),
      ),
    ).toEqual(doom(10, 3));
  });

  it("leave out the arguments that are ignored", () => {
    expect(
      doomActionFor(action("Generic_Door", [3, 16, 1, 99, 0], "use", true)),
    ).toEqual(doom(61, 3));
    expect(
      doomActionFor(action("Generic_Floor", [3, 8, 77, 2, 0], "use")),
    ).toEqual(doom(23, 3));
    expect(
      doomActionFor(action("Generic_Lift", [3, 32, 24, 1, 99], "use", true)),
    ).toEqual(doom(62, 3));
    expect(
      doomActionFor(action("Scroll_Ceiling", [3, 4, 0, 200, 100], "none")),
    ).toEqual(doom(250, 3));
  });

  it("play a mode that plays like Doom as the Doom action", () => {
    expect(
      doomActionFor(action("Generic_Floor", [3, 8, 0, 2, 0], "use", true)),
    ).toEqual(doom(60, 3));
    expect(
      doomActionFor(action("Generic_Door", [0, 64, 0, 34, 0], "use", true)),
    ).toEqual(doom(117, 0));
    expect(
      doomActionFor(action("Generic_Stairs", [3, 2, 8, 1, 0], "use")),
    ).toEqual(doom(7, 3));
    expect(
      doomActionFor(action("Generic_CrusherDist", [3, 8, 8, 0, 10], "walk")),
    ).toEqual(doom(25, 3));
  });

  it("leave repeat out of the changes for a line with no trigger", () => {
    expect(
      doomActionFor(action("Transfer_Heights", [3, 0], "none", true)),
    ).toEqual(doom(242, 3));
    expect(
      doomActionFor(
        action("Scroll_Texture_Offsets", [0], "none", true, { id: 4 }),
      ),
    ).toEqual(doom(255, 4));
    expect(
      doomActionFor(action("Generic_Floor", [3, 8, 0, 2, 0], "none", true)),
    ).toBeNull();
  });

  it("say what a mode played differently changes", () => {
    expect(
      doomActionFor(action("Generic_Crusher2", [3, 16, 16, 0, 10], "use")),
    ).toEqual(doom(164, 3, ["where it stops", "stopping"]));
    expect(
      doomActionFor(
        action("Ceiling_CrushAndRaiseDist", [3, 8, 8, 10, 1], "walk"),
      ),
    ).toEqual(doom(25, 3, ["crushing"]));
    expect(
      doomActionFor(
        action("Ceiling_CrushAndRaiseDist", [3, 8, 8, 10, 2], "walk"),
      ),
    ).toEqual(doom(25, 3, ["crushing", "stopping"]));
    expect(
      doomActionFor(action("Floor_RaiseAndCrushDoom", [3, 8, 10, 2], "walk")),
    ).toEqual(doom(56, 3));
    expect(
      doomActionFor(action("Floor_RaiseAndCrushDoom", [3, 8, 10, 1], "walk")),
    ).toEqual(doom(56, 3, ["stopping"]));
  });

  it("drop what Boom has no generalized line for", () => {
    expect(
      doomActionFor(action("Generic_Lift", [3, 32, 24, 0, 64], "use")),
    ).toBeNull();
    expect(
      doomActionFor(action("Generic_Door", [3, 16, 2, 34, 2], "use")),
    ).toBeNull();
    expect(
      doomActionFor(action("Generic_Floor", [3, 8, 0, 7, 0], "use")),
    ).toBeNull();
    expect(
      doomActionFor(action("Generic_Door", [0, 16, 0, 34, 0], "walk")),
    ).toBeNull();
  });

  it("order and dedupe the changes", () => {
    expect(orderedChanges(["light", "speed", "light", "trigger"])).toEqual([
      "trigger",
      "speed",
      "light",
    ]);
  });
});

const genericTriggers: [HexenTrigger, boolean][] = [
  ["walk", false],
  ["walk", true],
  ["use", false],
  ["use", true],
  ["shoot", false],
  ["shoot", true],
  ["use", false],
  ["use", true],
];

const octics = [8, 34, 69, 240];
const liftOctics = [8, 24, 38, 80];

function genericFormOf(boom: number): HexenAction | null {
  const kind = defined(generalizedKind(boom));
  const value = (id: string) =>
    fieldValue(boom, defined(kind.fields.find((field) => field.id === id)));
  const [trigger, repeat] = defined(genericTriggers[value("trigger")]);
  const tag = value("trigger") >= 6 ? 0 : 3;
  const speed = value("speed");
  const monsterField = kind.fields.find(
    (field) => field.id === "monsters" && (!field.when || field.when(boom)),
  );
  const monsters = monsterField ? fieldValue(boom, monsterField) === 1 : false;
  const form = (name: Name, args: number[]): HexenAction => ({
    special: hexen[name],
    id: 0,
    args,
    trigger,
    repeat,
    monsters,
  });
  switch (kind.class) {
    case "floor":
    case "ceiling": {
      const target = value("target");
      const change = value("change");
      const flags =
        change |
        (change ? value("model") << 2 : 0) |
        (value("direction") << 3) |
        (value("crush") << 4);
      return form(
        kind.class === "floor" ? "Generic_Floor" : "Generic_Ceiling",
        [
          tag,
          8 << speed,
          target >= 6 ? [24, 32][target - 6] : 0,
          target >= 6 ? 0 : target + 1,
          flags,
        ],
      );
    }
    case "door":
      return form("Generic_Door", [
        tag,
        16 << speed,
        value("kind"),
        defined(octics[value("delay")]),
        0,
      ]);
    case "locked": {
      const key = value("key");
      const isEither = value("skulls") === 1;
      const lock =
        key === 0
          ? 100
          : key === 7
            ? isEither
              ? 229
              : 101
            : isEither
              ? 129 + ((key - 1) % 3)
              : key;
      return form("Generic_Door", [tag, 16 << speed, value("kind"), 34, lock]);
    }
    case "lift":
      return form("Generic_Lift", [
        tag,
        8 << speed,
        defined(liftOctics[value("delay")]),
        value("target") + 1,
        0,
      ]);
    case "stairs":
      return form("Generic_Stairs", [
        tag,
        defined([2, 4, 16, 32][speed]),
        defined([4, 8, 16, 24][value("step")]),
        value("direction") | (value("ignore") << 1),
        0,
      ]);
    case "crusher":
      return form("Generic_CrusherDist", [
        tag,
        8 << speed,
        8 << speed,
        value("silent"),
        10,
      ]);
  }
}

function action(
  name: Name,
  args: number[],
  trigger: HexenTrigger,
  repeat = false,
  extra: Partial<HexenAction> = {},
): HexenAction {
  return { special: hexen[name], id: 0, args, trigger, repeat, ...extra };
}

describe("Hexen sector specials", () => {
  it("become the Doom ones, with Boom's damage, secret and friction bits", () => {
    expect(doomSectorSpecialFor(0)).toBe(0);
    expect(doomSectorSpecialFor(65)).toBe(1);
    expect(doomSectorSpecialFor(71)).toBe(7);
    expect(doomSectorSpecialFor(81)).toBe(17);
    expect(doomSectorSpecialFor(1024)).toBe(9);
    expect(doomSectorSpecialFor(71 | 1024)).toBe(7 | 128);
    expect(doomSectorSpecialFor(69 | 512)).toBe(5 | 64);
    expect(doomSectorSpecialFor(256)).toBe(7);
    expect(doomSectorSpecialFor(2048)).toBe(256);
    expect(doomSectorSpecialFor(4096)).toBe(512);
  });

  it("drop the ones Doom doesn't have", () => {
    for (const special of [1, 26, 73, 79, 85, 115, 200, 0x2000, 65 | 0x4000]) {
      expect(doomSectorSpecialFor(special), `${special}`).toBeNull();
    }
  });
});

import { describe, expect, it } from "vitest";

import { keyPresets, resolveKeys } from "./keymap";
import {
  type EditorShortcut,
  editorShortcuts,
  getIsScopeShared,
  scopeOf,
  shiftedKeys,
} from "./shortcuts";

describe("editor shortcuts", () => {
  it("gives every shortcut its own keys in every preset", () => {
    for (const preset of Object.keys(
      keyPresets,
    ) as (keyof typeof keyPresets)[]) {
      const keys = resolveKeys({ preset, keys: {} });
      const names = Object.keys(keys) as EditorShortcut[];
      const clashes = names.flatMap((name, at) =>
        names
          .slice(at + 1)
          .filter(
            (other) =>
              keys[name] !== "" &&
              keys[name] === keys[other] &&
              getIsScopeShared(scopeOf(name), scopeOf(other)),
          )
          .map((other) => `${name} and ${other}: ${keys[name]}`),
      );
      expect(clashes, preset).toEqual([]);
    }
  });

  it("zooms with = and - in every preset", () => {
    for (const preset of Object.keys(
      keyPresets,
    ) as (keyof typeof keyPresets)[]) {
      const keys = resolveKeys({ preset, keys: {} });
      expect([keys.zoomIn, keys.zoomOut], preset).toEqual(["=", "-"]);
    }
  });

  it("keeps a chosen key from a default that wants it too", () => {
    const keys = resolveKeys({ preset: "wadsmith", keys: { snap: "-" } });
    expect([keys.snap, keys.zoomOut, keys.zoomIn]).toEqual(["-", "", "="]);
  });

  it("names only shortcuts the table has in a preset", () => {
    for (const { keys } of Object.values(keyPresets)) {
      for (const name of Object.keys(keys)) {
        expect(editorShortcuts).toHaveProperty(name);
      }
    }
  });
});

it("matches Shift with a symbol by the symbol it types", () => {
  expect(shiftedKeys("mod+shift+\\")).toBe("mod+shift+|");
  expect(shiftedKeys("shift+/")).toBe("shift+?");
  expect(shiftedKeys("mod+\\")).toBeNull();
  expect(shiftedKeys("mod+shift+f")).toBeNull();
});

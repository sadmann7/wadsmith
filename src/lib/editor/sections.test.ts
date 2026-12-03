import { expect, it } from "vitest";

import { getIsSectionOpen, parseSections } from "./sections";

it("keeps only the sections saved as open or closed", () => {
  expect(parseSections('{"map":false,"height":true,"bad":1}')).toEqual({
    map: false,
    height: true,
  });
  expect(parseSections("not json")).toEqual({});
  expect(parseSections("[true]")).toEqual({});
});

it("takes Advanced from where it was kept before", () => {
  expect(parseSections(null, "open")).toEqual({ advanced: true });
  expect(parseSections('{"advanced":false}', "open")).toEqual({
    advanced: false,
  });
});

it("falls back to each section's default", () => {
  expect(getIsSectionOpen({}, "advanced", false)).toBe(false);
  expect(getIsSectionOpen({ advanced: true }, "advanced", false)).toBe(true);
});

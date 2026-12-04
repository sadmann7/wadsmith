import { describe, expect, it } from "vitest";

import { toggleVariants, type ToggleVariant } from "./toggle";

const variants: ToggleVariant[] = [
  "default",
  "outline",
  "segmented",
  "ghost",
  "floating",
];

describe("toggleVariants", () => {
  it.each(variants)(
    "keeps the %s variant's pressed colours under the pointer",
    (variant) => {
      const classes = toggleVariants({ variant }).split(" ");
      const styled = (state: string) =>
        classes.some((name) =>
          new RegExp(`(^|:)${state}:(bg|text)-`).test(name),
        );
      const plainHovers = classes.filter(
        (name) =>
          /^hover:.*?(?:^|:)(?:bg|text)-/.test(name) &&
          !/(?:^|:)(?:aria-pressed|data-checked):/.test(name),
      );
      for (const state of ["aria-pressed", "data-checked"]) {
        if (!styled(state)) continue;
        expect(
          plainHovers.filter((name) => !name.includes(`not-${state}:`)),
        ).toEqual([]);
      }
    },
  );
});

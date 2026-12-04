import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";

import { jsdocPlacement } from "./jsdoc-placement.ts";

RuleTester.describe = describe;
RuleTester.it = it;
const ruleTester = new RuleTester();

ruleTester.run("jsdoc-placement", jsdocPlacement, {
  valid: [
    {
      code: "/** Builds the WAD for a map. */\nexport function compileMap() {}",
      filename: "compile.ts",
    },
    {
      code: "/** Reads the IWAD the player picked. */\nexport function useIwad() {}",
      filename: "use-iwad.tsx",
    },
    {
      code: "interface Props {\n  /** Whether the room is a door. */\n  isDoor?: boolean;\n}",
      filename: "room-row.tsx",
    },
    {
      code: "/**\n * Builds the engine.\n */\nfunction main() {}",
      filename: "setup-engine.ts",
    },
    {
      code: "/** Builds the WAD. */\nfunction compileMap() {}\nexport { compileMap };",
      filename: "compile.ts",
    },
    {
      code: "// Woof reads this before the first frame.\nfunction frameRate() {}",
      filename: "frame.ts",
    },
  ],
  invalid: [
    {
      code: "const a = 1;\n/** Renders the inspector. */\nexport function Inspector() {}",
      filename: "inspector.tsx",
      errors: [
        "Drop the JSDoc on the `Inspector` component; document its props instead.",
      ],
    },
    {
      code: "const a = 1;\n/** The room row. */\nexport const RoomRow = React.memo(function RoomRow() {});",
      filename: "room-row.tsx",
      errors: [
        "Drop the JSDoc on the `RoomRow` component; document its props instead.",
      ],
    },
    {
      code: "export const a = 1;\n/** Clamps the angle. */\nfunction clampAngle() {}",
      filename: "compile.ts",
      errors: [
        "Drop the JSDoc on the internal helper `clampAngle`; only exported API gets JSDoc.",
      ],
    },
    {
      code: "export const a = 1;\n/** Clamps the angle. */\nconst clampAngle = () => {};",
      filename: "compile.ts",
      errors: [
        "Drop the JSDoc on the internal helper `clampAngle`; only exported API gets JSDoc.",
      ],
    },
  ],
});

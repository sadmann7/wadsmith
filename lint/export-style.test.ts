import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";

import { exportStyle } from "./export-style.ts";

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester();
const ui = "/repo/src/components/ui/button.tsx";
const lib = "/repo/src/lib/map/edit.ts";

ruleTester.run("export-style", exportStyle, {
  valid: [
    { code: "function Button() {}\nexport { Button };", filename: ui },
    { code: "export function snap() {}", filename: lib },
    {
      code: 'export { default, generateMetadata } from "@/app/maps/[id]/page";',
      filename: "/repo/src/app/maps/[id]/play/page.tsx",
    },
    {
      code: 'function Dialog() {}\nexport { Dialog };\nexport { DialogClose } from "@ui-sdk/react/dialog";',
      filename: ui,
    },
    {
      code: 'import { Room } from "./room";\nexport { Room };',
      filename: "/repo/rooms/src/index.ts",
    },
    {
      code: "const a = 1;\nexport { a };",
      filename: "/repo/src/lib/map/edit.test.ts",
    },
  ],
  invalid: [
    {
      code: "export function Button() {}",
      filename: ui,
      errors: [
        "Add this to the `export { ... }` list at the end of the file instead of exporting it here.",
      ],
    },
    {
      code: "function Button() {}\nexport { Button };\nconst size = 1;",
      filename: ui,
      errors: ["Move the `export { ... }` list to the end of the file."],
    },
    {
      code: "const a = 1;\nconst b = 2;\nexport { a };\nexport { b };",
      filename: ui,
      errors: ["Merge the exports into one `export { ... }` list."],
    },
    {
      code: "function snap() {}\nexport { snap };",
      filename: lib,
      errors: [
        "Export each declaration where it's declared instead of in an `export { ... }` list.",
      ],
    },
  ],
});

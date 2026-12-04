import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";

import { namespaceImports, sameFolderImports } from "./import-style.ts";

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester();
const root = "/repo/src";

ruleTester.run("namespace-imports", namespaceImports, {
  valid: [
    'import * as React from "react";',
    { code: 'import type { ReactNode } from "react";', filename: "a.ts" },
    { code: 'import { type ReactNode } from "react";', filename: "a.ts" },
    'import * as DialogPrimitive from "@ui-sdk/react/dialog";',
    'import { useShortcut } from "@ui-sdk/react/shortcuts";',
    'import { createParts } from "@ui-sdk/react/primitive";',
    {
      code: 'import type { AgentAction } from "@ui-sdk/react/agent";',
      filename: "a.ts",
    },
  ],
  invalid: [
    {
      code: 'import { useState } from "react";',
      errors: [
        'Import React as a namespace: `import * as React from "react"`.',
      ],
    },
    {
      code: 'import React from "react";',
      errors: [
        'Import React as a namespace: `import * as React from "react"`.',
      ],
    },
    {
      code: 'import { Radio, RadioGroup } from "@ui-sdk/react/radio";',
      errors: [
        'Import UI SDK parts as a namespace, like `import * as RadioPrimitive from "@ui-sdk/react/radio"`, instead of `Radio`, `RadioGroup`.',
      ],
    },
    {
      code: 'import { AlertDialog as Root } from "@ui-sdk/react/alert-dialog";',
      errors: [
        'Import UI SDK parts as a namespace, like `import * as AlertDialogPrimitive from "@ui-sdk/react/alert-dialog"`, instead of `Root`.',
      ],
    },
  ],
});

ruleTester.run("same-folder-imports", sameFolderImports, {
  valid: [
    {
      code: 'import { compileMap } from "@/lib/wad/compile";',
      filename: `${root}/lib/map/storage.ts`,
    },
    {
      code: 'import { storage } from "./storage";',
      filename: `${root}/lib/map/edit.ts`,
    },
    {
      code: 'import { Button } from "@/components/ui/button";',
      filename: `${root}/components/editor/inspector.tsx`,
    },
  ],
  invalid: [
    {
      code: 'import { checkMap } from "@/lib/map/checks";',
      filename: `${root}/lib/map/check-worker.ts`,
      errors: ["Import from the same folder with `./checks`."],
      output: 'import { checkMap } from "./checks";',
    },
    {
      code: 'import { Button } from "@/components/ui/button";',
      filename: `${root}/components/ui/dialog.tsx`,
      errors: ["Import from the same folder with `./button`."],
      output: 'import { Button } from "./button";',
    },
  ],
});

import { dirname, relative, resolve } from "node:path";

interface Node {
  type: string;
  range: [number, number];
  importKind?: string;
  source: { value: unknown; range: [number, number] };
  specifiers: {
    type: string;
    importKind?: string;
    imported?: { name?: string; value?: string };
    local: { name: string };
  }[];
}

interface Context {
  filename: string;
  cwd?: string;
  report: (diagnostic: {
    node: Node | Node["source"];
    message: string;
    fix?: (fixer: {
      replaceText: (node: Node["source"], text: string) => unknown;
    }) => unknown;
  }) => void;
}

const UI_SDK_PART = /^@ui-sdk\/react\/[\w-]+$/;
const COMPONENT = /^[A-Z]/;
const SOURCE_ROOT = /^(.*?[\\/])src[\\/]/;

export const namespaceImports = {
  meta: {
    type: "suggestion" as const,
    docs: {
      description:
        'Imports React, and UI SDK components and parts, as namespaces: `import * as React from "react"`, `import * as DialogPrimitive from "@ui-sdk/react/dialog"`',
    },
  },
  create(context: Context) {
    return {
      ImportDeclaration(node: Node) {
        const source = node.source.value;
        if (typeof source !== "string" || node.importKind === "type") return;
        const values = node.specifiers.filter(
          (specifier) =>
            specifier.type !== "ImportNamespaceSpecifier" &&
            specifier.importKind !== "type",
        );
        if (source === "react" && values.length > 0) {
          context.report({
            node,
            message:
              'Import React as a namespace: `import * as React from "react"`.',
          });
        }
        if (!UI_SDK_PART.test(source)) return;
        const components = values.filter(
          (specifier) =>
            specifier.type === "ImportSpecifier" &&
            COMPONENT.test(
              specifier.imported?.name ?? specifier.imported?.value ?? "",
            ),
        );
        if (components.length > 0) {
          context.report({
            node,
            message: `Import UI SDK parts as a namespace, like \`import * as ${partName(source)}Primitive from "${source}"\`, instead of ${components.map((specifier) => `\`${specifier.local.name}\``).join(", ")}.`,
          });
        }
      },
    };
  },
};

export const sameFolderImports = {
  meta: {
    type: "suggestion" as const,
    fixable: "code" as const,
    docs: {
      description:
        "Imports from the same folder with `./` and from other folders with `@/`",
    },
  },
  create(context: Context) {
    const root = SOURCE_ROOT.exec(context.filename)?.[1];
    return {
      ImportDeclaration(node: Node) {
        const source = node.source.value;
        if (!root || typeof source !== "string" || !source.startsWith("@/")) {
          return;
        }
        const target = resolve(root, "src", source.slice(2));
        if (dirname(target) !== dirname(context.filename)) return;
        const local = `./${relative(dirname(context.filename), target)}`;
        context.report({
          node: node.source,
          message: `Import from the same folder with \`${local}\`.`,
          fix: (fixer) => fixer.replaceText(node.source, `"${local}"`),
        });
      },
    };
  },
};

function partName(source: string) {
  return (source.split("/").at(-1) ?? "")
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join("");
}

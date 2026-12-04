interface Node {
  type: string;
  range: [number, number];
  source?: unknown;
  declaration?: Node | null;
  declarations?: { id?: { name?: string } }[];
  id?: { name?: string } | null;
  specifiers?: { local?: { name?: string } }[];
}

interface Context {
  filename: string;
  sourceCode: { ast: { body: Node[] } };
  report: (diagnostic: { node: Node; message: string }) => void;
}

const UI_FOLDER = /[\\/]src[\\/]components[\\/]ui[\\/][^\\/]+$/;
const TEST_FILE = /\.(test|spec)\.[jt]sx?$/;

export const exportStyle = {
  meta: {
    type: "suggestion" as const,
    docs: {
      description:
        "Ends each file in src/components/ui with one `export { ... }` list, like shadcn/ui, and exports each declaration where it's declared everywhere else",
    },
  },
  create(context: Context) {
    if (TEST_FILE.test(context.filename)) return {};
    const isUi = UI_FOLDER.test(context.filename);
    return {
      "Program:exit"() {
        const { body } = context.sourceCode.ast;
        const lists = body.filter(
          (statement) =>
            statement.type === "ExportNamedDeclaration" &&
            !statement.declaration &&
            !statement.source,
        );
        if (!isUi) {
          const declared = declaredNames(body);
          const local = lists.filter((list) =>
            list.specifiers?.some((specifier) =>
              declared.has(specifier.local?.name ?? ""),
            ),
          );
          for (const list of local) {
            context.report({
              node: list,
              message:
                "Export each declaration where it's declared instead of in an `export { ... }` list.",
            });
          }
          return;
        }
        for (const statement of body) {
          if (
            statement.type === "ExportNamedDeclaration" &&
            statement.declaration
          ) {
            context.report({
              node: statement,
              message:
                "Add this to the `export { ... }` list at the end of the file instead of exporting it here.",
            });
          }
        }
        for (const list of lists.slice(0, -1)) {
          context.report({
            node: list,
            message: "Merge the exports into one `export { ... }` list.",
          });
        }
        const last = lists.at(-1);
        const after = last ? body.slice(body.indexOf(last) + 1) : [];
        if (after.some((statement) => !statement.source)) {
          context.report({
            node: last as Node,
            message: "Move the `export { ... }` list to the end of the file.",
          });
        }
      },
    };
  },
};

function declaredNames(body: Node[]) {
  const names = new Set<string>();
  for (const statement of body) {
    const declaration =
      statement.type === "ExportNamedDeclaration"
        ? statement.declaration
        : statement;
    if (!declaration) continue;
    if (declaration.id?.name) names.add(declaration.id.name);
    for (const item of declaration.declarations ?? []) {
      if (item.id?.name) names.add(item.id.name);
    }
  }
  return names;
}

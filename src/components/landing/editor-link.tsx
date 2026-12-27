import type * as React from "react";

// A full page load, so the browser can warn on Back about unsaved edits.
export function EditorLink(props: React.ComponentProps<"a">) {
  return <a {...props} />;
}

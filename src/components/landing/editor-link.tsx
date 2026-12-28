import type * as React from "react";

// Only a full page load lets the browser warn about unsaved edits on Back.
export function EditorLink(props: React.ComponentProps<"a">) {
  return <a {...props} />;
}

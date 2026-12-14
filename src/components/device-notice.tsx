import { createLocalStorage } from "@ui-sdk/core";
import { Monitor } from "lucide-react";
import * as React from "react";

import { Button } from "@/components/ui/button";

const savedNotice = createLocalStorage("wadsmith:device-notice");
// Phones and tablets without a keyboard or mouse can't edit or play.
const touchOnlyQuery = "(hover: none) and (pointer: coarse)";

export function useTouchOnly() {
  return React.useSyncExternalStore(subscribeTouchOnly, getIsTouchOnly);
}

export function DeviceNotice() {
  const touchOnly = useTouchOnly();
  const [dismissed, setDismissed] = React.useState(
    () => savedNotice.get() !== null,
  );
  if (!touchOnly || dismissed) return null;
  return (
    <section
      aria-label="Device requirements"
      className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-fit items-center gap-2 rounded-[6px] border border-input bg-card p-2 text-foreground shadow-lg"
    >
      <Monitor
        size={16}
        aria-hidden="true"
        className="shrink-0 text-muted-foreground"
      />
      <p className="m-0 text-sm">Use a keyboard and mouse to edit and play.</p>
      <Button
        onClick={() => {
          savedNotice.set("1");
          setDismissed(true);
        }}
      >
        Got it
      </Button>
    </section>
  );
}

function subscribeTouchOnly(listener: () => void) {
  const query = matchMedia(touchOnlyQuery);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}

function getIsTouchOnly() {
  return matchMedia(touchOnlyQuery).matches;
}

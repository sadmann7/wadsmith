import * as React from "react";

// Chrome matches :focus-visible after any key press, shortcuts included, so
// only Tab counts as moving focus by keyboard.
export function useInputMode() {
  React.useEffect(() => {
    const root = document.documentElement;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Tab") root.dataset.inputMode = "keyboard";
    };
    const onPointerDown = () => {
      root.dataset.inputMode = "pointer";
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("pointerdown", onPointerDown, true);
      delete root.dataset.inputMode;
    };
  }, []);
}

// Which way a step went, read from what caused it: the field counts from zero
// when it is empty, and its limits hide the direction.
export function stepWay(details: { reason: string; event?: Event }) {
  if (details.reason === "increment-press") return 1;
  if (details.reason === "decrement-press") return -1;
  const key =
    details.reason === "step-key" && details.event instanceof KeyboardEvent
      ? details.event.key
      : "";
  if (key === "ArrowUp" || key === "PageUp") return 1;
  return key === "ArrowDown" || key === "PageDown" ? -1 : 0;
}

// A number is half typed until Enter or leaving the field commits it, so the
// 2 on the way to 256 is never a value to put on the map. Refusing it leaves
// the typed text in the field.
export function refuseHalfTyped(details: {
  reason: string;
  cancel: () => void;
}) {
  if (details.reason !== "input-change") return false;
  details.cancel();
  return true;
}

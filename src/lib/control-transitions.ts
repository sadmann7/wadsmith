let hold = 0;

export function holdControlTransitions() {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const current = ++hold;
  root.dataset.holdTransitions = "";
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (current === hold) delete root.dataset.holdTransitions;
    }),
  );
}

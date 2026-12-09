const typedFields = new Set(["text", "number", "search"]);
const typeaheadLists =
  '[role="combobox"], [role="listbox"]:not([data-slot="thing-grid"]), [role="menu"]';

// Letters belong to typeahead in lists, except the thing grid, which has none.
export function mapKeys() {
  return !document.activeElement?.closest(typeaheadLists);
}

const editableRoles = new Set(["textbox", "searchbox", "spinbutton"]);

export function notTyping() {
  const focused = document.activeElement;
  if (!(focused instanceof HTMLElement)) return true;
  if (focused.closest('[role="dialog"], [role="alertdialog"]')) return false;
  const role = focused.getAttribute("role");
  return !(
    focused.isContentEditable ||
    /^(INPUT|TEXTAREA|SELECT)$/.test(focused.tagName) ||
    (role !== null && editableRoles.has(role))
  );
}

// Enter, or Escape outside an open list, ends an edit in a field of `panel`,
// and Escape lets go of a closed select. Keys from a dialog the panel opened
// reach it through React's portals, so the field must sit inside the panel.
export function endsFieldEdit(event: KeyboardEvent, panel: Element) {
  const field = event.target;
  const isSelect =
    field instanceof HTMLButtonElement &&
    field.getAttribute("role") === "combobox";
  if (
    !(
      isSelect ||
      (field instanceof HTMLInputElement && typedFields.has(field.type))
    ) ||
    !panel.contains(field) ||
    event.isComposing ||
    // Safari ends a composition with an Enter that isn't marked as composing.
    event.keyCode === 229 ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey
  ) {
    return false;
  }
  if (event.key === "Enter") return !isSelect;
  return (
    event.key === "Escape" && field.getAttribute("aria-expanded") !== "true"
  );
}

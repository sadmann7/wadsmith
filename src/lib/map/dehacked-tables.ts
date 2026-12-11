// The engine's own sprite, state and thing tables in DeHackEd order, which the
// engine build writes to dehacked-tables.json beside woof.wasm.
export interface DehackedTables {
  sprites: readonly string[];
  states: readonly (readonly [sprite: number, frame: number])[];
  // A thing with no editor number has -1.
  things: readonly (readonly [
    type: number,
    spawnState: number,
    radius: number,
    height: number,
    flags: number,
  ])[];
}

export const dehackedTablesFile = "dehacked-tables.json";

export function readDehackedTables(value: unknown): DehackedTables {
  const { sprites, states, things } = (value ?? {}) as Record<string, unknown>;
  if (
    !getIsListOf(sprites, (name) => typeof name === "string") ||
    !getIsListOf(states, (state) => getIsNumbers(state, 2)) ||
    !getIsListOf(things, (thing) => getIsNumbers(thing, 5))
  ) {
    throw new Error("The engine's DeHackEd tables aren't readable.");
  }
  return { sprites, states, things } as DehackedTables;
}

function getIsListOf(value: unknown, test: (item: unknown) => boolean) {
  return Array.isArray(value) && value.length > 0 && value.every(test);
}

function getIsNumbers(value: unknown, length: number) {
  return (
    Array.isArray(value) &&
    value.length === length &&
    value.every((item) => Number.isInteger(item))
  );
}

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  dehackedTablesFile,
  readDehackedTables,
} from "@/lib/map/dehacked-tables";

const engineDirectory = resolve(import.meta.dirname, "../../../public/engine");

// For Node, where the built engine sits in public/engine.
export function readEngineDehackedTables(directory = engineDirectory) {
  return readDehackedTables(
    JSON.parse(readFileSync(resolve(directory, dehackedTablesFile), "utf8")),
  );
}

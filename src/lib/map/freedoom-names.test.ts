import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { gunzipSync } from "node:zlib";
import { expect, it } from "vitest";

import { iwadFile } from "@/lib/engine/iwad";
import { readWadAssets } from "@/lib/wad/assets";

import { bundledNames } from "./freedoom-names";

const freedoom = resolve(
  import.meta.dirname,
  "../../../public/engine",
  iwadFile,
);

it.skipIf(!existsSync(freedoom))(
  "names the textures and flats of the bundled Freedoom",
  () => {
    const data = new Uint8Array(gunzipSync(readFileSync(freedoom)));
    const { walls, flats, middles, textures, custom } =
      readWadAssets(data).names;
    expect(bundledNames).toEqual({ walls, flats, middles, textures, custom });
  },
);

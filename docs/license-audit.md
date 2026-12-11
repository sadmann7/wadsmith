# License audit

Can Wadsmith's own code move to MIT while Woof stays GPL-2.0? Only if none of it is ported or adapted from GPL projects. This audit checks that, as of `0e12715` on `main`, 9 December 2026.

## Result

**Yes.** Wadsmith's own code is MIT. Woof, `engine/woof.patch` and the compiled engine stay GPL-2.0-or-later, with the GPL text in `engine/LICENSE`.

The audit found four files derived from GPL code:

| File | Derived from | License of the source |
| --- | --- | --- |
| `src/lib/wad/vanilla-view.ts` | Doom 1.9's renderer, `r_bsp.c`, `r_segs.c`, `r_plane.c`, `r_things.c` | GPL-2.0-or-later (id Software's 1999 release, and Woof) |
| `src/lib/map/hexen-actions.ts` | GZDoom's `wadsrc/static/xlat/base.txt` and `xlat/doom.txt` | GPL-3.0 (the GZDoom repository) |
| `src/lib/map/hexen-actions.test.ts` | the same GZDoom tables, rebuilt in its `gzdoomForm` helper | GPL-3.0 |
| `src/lib/map/doom-info.ts` | Woof's `src/info.c` | GPL-2.0-or-later |

Each was replaced with clean code, written without reading the GPL sources or the old files beyond their exported API and call sites:

| Replaced | By | Sources record |
| --- | --- | --- |
| `vanilla-view.ts` | [#369](https://github.com/sadmann7/wadsmith/pull/369), a new view counter written from the Doom wiki's renderer pages | `docs/sources/vanilla-view.md` |
| `doom-info.ts` | [#371](https://github.com/sadmann7/wadsmith/pull/371): thing sizes in `thing-info.ts`, generated from the Doom wiki; DeHackEd's sprite, state and thing tables dumped from Woof into `public/engine/dehacked-tables.json` by a GPL program in `engine/woof.patch`, and read by the app as data at runtime | `docs/sources/thing-info.md`, `docs/sources/dehacked.md` |
| `hexen-actions.ts` and its test | [#372](https://github.com/sadmann7/wadsmith/pull/372), rebuilt from the Doom wiki, `boomref.txt` and the ZDoom wiki's action special pages | `docs/sources/hexen-actions.md` |

The Doom wiki's text is CC BY-SA 4.0 and the ZDoom wiki's is GFDL 1.2. The rewrites take facts from them, such as numbers, names and behavior, and copy no text. Some ZDoom wiki special pages end with a "Conversions from linedef types" section that restates GZDoom's tables. The `hexen-actions.ts` rewrite skipped those sections, but saw a few rows on four pages after choosing its own values, and changed nothing to match them.

`LICENSE`, `package.json`, the README and the `/source` page now say MIT for the app and GPL-2.0-or-later for the engine, and `/source` keeps the engine's source offer.

The rest of this document is the audit as of `0e12715`, before the rewrites.

| Verdict | Files |
| --- | --- |
| Our own code | 51 |
| Follows a public format spec only | 11 |
| Derived from GPL code, blocks MIT | 4 |
| Derived from GPL code, stays GPL with the engine | 1 (`engine/woof.patch`) |
| License text and notices | 4 |

## Evidence for the derived files

### `src/lib/wad/vanilla-view.ts`

The file says it is a port:

> A port of the parts of Doom 1.9's renderer (r_bsp.c, r_segs.c, r_plane.c, r_things.c) that decide how many visplanes, drawsegs, solid segs, openings and sprites a view fills

Its `checkCoord` table matches `checkcoord` in `linuxdoom-1.10/r_bsp.c`, row for row:

```c
int	checkcoord[12][4] =
{
    {3,0,2,1},
    {3,0,2,0},
    {3,1,2,0},
    {0},
    {2,0,2,1},
    {0,0,0,0},
    {3,1,3,0},
    {0},
    {2,0,3,1},
    {2,1,3,1},
    {2,1,3,0}
};
```

```ts
const checkCoord = [
  [3, 0, 2, 1],
  [3, 0, 2, 0],
  [3, 1, 2, 0],
  [0, 0, 0, 0],
  [2, 0, 2, 1],
  [0, 0, 0, 0],
  [3, 1, 3, 0],
  [0, 0, 0, 0],
  [2, 0, 3, 1],
  [2, 1, 3, 1],
  [2, 1, 3, 0],
];
```

Its functions follow the renderer's one for one: `newPlane`, `findPlane`, `checkPlane`, `storeWallRange`, `clipSolid`, `clipPass`, `addLine`, `checkBox`, `subsector`, `renderNode`, `pointOnSide` and `slopeDiv` match `R_NewPlane`, `R_FindPlane`, `R_CheckPlane`, `R_StoreWallRange`, `R_ClipSolidWallSegment`, `R_ClipPassWallSegment`, `R_AddLine`, `R_CheckBBox`, `R_Subsector`, `R_RenderBSPNode`, `R_PointOnSide` and `SlopeDiv`. It was added in [#158](https://github.com/sadmann7/wadsmith/pull/158) and [#208](https://github.com/sadmann7/wadsmith/pull/208).

`src/lib/wad/view-check.ts`, `src/lib/wad/vanilla-worker.ts` and `src/lib/wad/view-check.test.ts` only call it and are our own code.

### `src/lib/map/hexen-actions.ts` and its test

[#225](https://github.com/sadmann7/wadsmith/pull/225) says:

> Doom and Boom specials 1–269 are translated back from their Hexen form, following GZDoom's `xlat` tables

The file's comments name the source: "The Doom specials GZDoom's xlat/base.txt lets monsters trigger" and "GZDoom's xlat/base.txt turns each Boom generalized range into one of these". The rows match `xlat/base.txt`, including its arguments:

```
  1 = USE|MONST|REP,	Door_Raise (0, D_SLOW, VDOORWAIT, tag)
  2 = WALK,		Door_Open (tag, D_SLOW)
  6 = WALK,		Ceiling_CrushAndRaiseDist (tag, 8, C_NORMAL, 10)
  7 = USE,		Stairs_BuildUpDoom (tag, ST_SLOW, 8)
```

```ts
  [1, "use", true, 12, [0, 16, 150, "tag"]],
  [2, "walk", false, 11, ["tag", 16]],
  [6, "walk", false, 168, ["tag", 8, 16, 10]],
  [7, "use", false, 217, ["tag", 2, 8]],
```

`monsterSpecials` is the set of rows marked `MONST` there. `hexenBits = 0x3fe0 << 3` and `sectorTypes` come from the `sector bitmask 0x3fe0 <<= 3` and `sector N = ...` lines in `xlat/doom.txt`. In the test, `gzdoomForm` is documented as "The Hexen special and arguments GZDoom's xlat/base.txt gives a Boom generalized special" and rebuilds those generalized rows. GitHub reports GZDoom's license as GPL-3.0, and the `xlat` files carry no other license.

The translation logic around the tables, such as finding the nearest special and listing what changes, is our own. The tables are what makes the file derived.

### `src/lib/map/doom-info.ts`

The file starts:

> Doom's sprite names, states and things as Woof's info.c lists them

[#167](https://github.com/sadmann7/wadsmith/pull/167) says it uses "Doom's state and sprite tables taken from Woof's info.c". `spriteNames` is `sprnames` in order. `stateFrames` encodes each entry of `states[]` as sprite × 64 + frame: it starts `0, 68` for `{SPR_TROO,0,...}` and `{SPR_SHTG,4,...}`, the first two states in Woof's `info.c`. `vanillaThings` and `vanillaHealth` are columns of `mobjinfo[]`. Woof's `info.c` is under "the GNU General Public License ... either version 2 ... or (at your option) any later version".

These are numbers and names, not logic, so a lawyer may hold they're facts that copyright doesn't cover. It was still extracted from a GPL file, so this audit counts it as derived. `src/lib/map/dehacked.ts`, `src/lib/wad/custom-things.ts` and `src/lib/map/sound.ts` use it and are our own code.

## What a clean rewrite would take

- **`vanilla-view.ts`, about 750 lines.** Someone who hasn't read Doom's `r_*.c` files writes the counter from a written description of what each limit counts. Exact counts depend on the original algorithm, so expect counts that are off by a step more often than now, and retune `view-check.test.ts`. Another way: move the counting into the engine through `engine/woof.patch`, which is GPL anyway, and have the app call it the way it already calls `_wadsmith_net_waiting_players`. That depends on the app and the engine counting as separate programs, which an MIT app needs in any case.
- **`hexen-actions.ts` and its test, about 950 and 400 lines.** Rebuild the 269-row table, the monster set and the sector map from the public docs: Doom's and Boom's linedef types (the Doom wiki and `boomref.txt`) and the ZDoom wiki's action specials, choosing each argument from the documented speed, delay and lip. Many rows will come out the same, because the specs fix them. The rebuild needs a written record of the source for each row, and the test needs expected values from the same docs rather than from GZDoom's tables. Several hours of careful work.
- **`doom-info.ts`, about 500 lines.** Regenerate the tables from a source that isn't GPL, such as the DeHackEd and Doom wiki thing and state lists, with a script kept in the repo. The Doom wiki is under CC BY-SA, so check its terms too. Or read the tables from the running engine at load time, with the same caveat as the engine option above. About an hour.

Alternatively, these four files stay GPL-2.0-or-later and everything else becomes MIT. Then any build that bundles them, which is the deployed app, is GPL as a whole, so this only helps people who reuse other files.

## History

[#121](https://github.com/sadmann7/wadsmith/pull/121) first licensed the repo under MIT, then switched to GPL-2.0-or-later before merging. Its description says "GPL-2.0-or-later matches Woof and the GPL Doom tools Wadsmith builds on, so code can move between them." The three derived sources above came in later, in #158, #167, #208 and #225.

`git log` matches for "port", "UDB", "Doom Builder", "ZDBSP", "glBSP", "GPL", "adapted", "copied from" and "based on" turn up no other port. [#156](https://github.com/sadmann7/wadsmith/pull/156) adds an Ultimate Doom Builder key preset: twelve key bindings, with no code from UDB. #319, #321 and #88 match only on words like "report" and "import".

## Contributors

```
$ git shortlog -se HEAD
   354	Sadman Sakib <68962712+sadmann7@users.noreply.github.com>
     4	sadman <68962712+sadmann7@users.noreply.github.com>
```

Every commit is authored by sadmann7, and agents commit as sadmann7. No commit has a `Co-authored-by` line, and all 366 pull requests were opened by sadmann7. Nobody else has to agree to a license change.

## Dependencies

`pnpm licenses list` over all dependencies finds MIT (135), Apache-2.0 (14), ISC (7), MIT OR Apache-2.0 (5), BSD-2-Clause (3), BSD-3-Clause (2), MPL-2.0 (2), and one each of OFL-1.1, CC0-1.0, CC-BY-4.0, BlueOak-1.0.0, 0BSD and LGPL-3.0-or-later.

The LGPL package is `@img/sharp-libvips-linux-x64`, a prebuilt native library that `sharp` loads, which comes in through `next` and `wrangler`. It isn't in the repo or in the client bundle, and the LGPL allows dynamic use from code under any license. Nothing is GPL.

Nothing is vendored. Woof, its third-party libraries and Freedoom (BSD-3-Clause) are downloaded by `scripts/setup-engine.mjs` and aren't committed.

## Files checked

The grep from the issue, `git grep -liE "doom ?builder|udb|gzdoom|zdbsp|glbsp|zennode|slade|eureka|chocolate|prboom|gpl|ported from|based on"`, hits 27 files. Many hits are accidental: `waitinGPLayers`, `ceilinGPLane` and `cloUDBase` match `gpl` and `udb`. A second pass looked for C file names, `R_`/`P_` function names, Doom's fixed-point and angle tables, `rndtable`, "port", "copied", "adapted", every mention of another Doom project, and long numeric tables in all of `src/`, `rooms/`, `lint/` and `scripts/`. It added the node builder, the movers and the other files below.

### License text and notices

| File | Note |
| --- | --- |
| `LICENSE` | GPL-2.0 text at the time; now MIT, with the GPL text in `engine/LICENSE` |
| `README.md` | License section said GPL-2.0-or-later; now MIT for the app and GPL for the engine |
| `package.json` | `"license": "GPL-2.0-or-later"` at the time; now `"MIT"` |
| `src/app/source/page.tsx` | GPL source offer for the engine and for Wadsmith; now MIT for Wadsmith, with the engine's offer kept |

### Derived from GPL code

| File | Reason |
| --- | --- |
| `src/lib/wad/vanilla-view.ts` | Port of Doom 1.9's `r_bsp.c`, `r_segs.c`, `r_plane.c` and `r_things.c`; `checkcoord` copied |
| `src/lib/map/hexen-actions.ts` | Line, monster and sector tables taken from GZDoom's `xlat/base.txt` and `xlat/doom.txt` (GPL-3.0) |
| `src/lib/map/hexen-actions.test.ts` | `gzdoomForm` rebuilds GZDoom's generalized `xlat` rows |
| `src/lib/map/doom-info.ts` | Sprite, state and thing tables taken from Woof's `info.c` |
| `engine/woof.patch` | Patch to Woof, adding `src/wadsmith*.c`, which are linked into Woof. Stays GPL-2.0 with the engine |

### Follows a public format spec only

| File | Reason |
| --- | --- |
| `src/lib/wad/udmf.ts` | Reads UDMF TEXTMAP per the UDMF spec; its GZDoom comment describes behavior, not code |
| `src/lib/wad/udmf.test.ts` | Hand-written TEXTMAP fixtures in the format UDB writes |
| `src/lib/wad/inspect.ts` | Reads WAD directories and UDMF namespaces; names GZDoom, DSDA-Doom, Eternity and UDB in messages to the user |
| `src/lib/wad/inspect.test.ts` | Tests those messages |
| `src/lib/wad/test-wad.ts` | Builds test WADs in the Doom WAD format; mentions that UDB saves a lump |
| `src/lib/wad/compile.ts` | Writes Doom-format lumps per the Unofficial Doom Specs |
| `src/lib/wad/decompile.ts` | Reads Doom-format lumps per the same specs |
| `src/lib/wad/limits.ts` | Doom 1.9's fixed limits, as numbers listed on the Doom wiki |
| `src/lib/map/boom.ts` | Boom's generalized linedef bit fields per `boomref.txt` |
| `src/lib/map/dehacked.ts` | Reads DEHACKED and BEX patches per the DeHackEd and BEX docs; uses `doom-info.ts` |
| `src/lib/map/catalog.ts` | Doom's line, sector and thing numbers with our own descriptions |

### Our own code

| File | Reason |
| --- | --- |
| `src/lib/wad/nodes.ts` | Node builder for exported WADs, written here in the first commit. Picks the partition by `splits * 8 + abs(left - right)`, a textbook score; the weight 8 is the same number as ZDBSP's default split cost, but no code is shared |
| `src/lib/wad/blockmap.ts` | Blockmap builder written from the format's description |
| `src/lib/wad/view-check.ts` | Searches for the worst views; calls `vanilla-view.ts` |
| `src/lib/wad/view-check.test.ts` | Tests the above |
| `src/lib/wad/vanilla-worker.ts` | Worker that runs the view check |
| `src/lib/wad/vanilla-check.ts` | Runs the compiler and reports refusals |
| `src/lib/wad/custom-things.ts` | Applies DEHACKED things to the map check; uses `doom-info.ts` |
| `src/lib/map/sound.ts` | Breadth-first flood over rooms; reproduces how `P_RecursiveSound` behaves without its code |
| `src/lib/preview/movers.ts` | Works out where doors, lifts and stairs stop from documented behavior; `0x199257` is one measured fact about the donut overrun, not code |
| `src/lib/preview/render.ts` | WebGL preview of the map |
| `src/lib/map/line-of-fire.ts` | Geometry of a hitscan lane |
| `src/lib/map/reach.ts` | Graph search over rooms |
| `src/lib/map/stuck.ts` | Bounding-box overlap checks |
| `src/lib/map/standing.ts` | Nearest free spot by repeated pushes |
| `src/lib/map/freedoom-names.ts` | Lump names from Freedoom (BSD-3-Clause), not code |
| `src/lib/map/freedoom-textures.ts` | Lump names from Freedoom (BSD-3-Clause), not code |
| `src/lib/editor/keymap.ts` | Key rebinding, plus a 12-key UDB preset; key choices are not code |
| `src/lib/editor/keymap.test.ts` | Tests the above |
| `src/components/editor/editor-screen.tsx` | A comment compares one behavior to UDB's visual mode |
| `src/components/episodes/episode-screen.tsx` | Matched `cloudBase` |
| `src/components/play/play-panel.tsx` | Matched `waitingPlayers` |
| `src/components/play/play-panel.test.tsx` | Matched `waitingPlayers` |
| `src/lib/engine/netgame.test.ts` | Matched `waitingPlayers` |
| `src/lib/engine/runtime.ts` | Matched `waitingPlayers`; calls the engine through its exported functions |
| `src/lib/engine/coop.ts` | Names Woof's `DISCONNECT` packet, built by its own code |
| `src/lib/engine/game.ts` | Picks the IWAD file name Woof expects |
| `src/lib/episodes/cloud.ts` | Matched `cloudBase` |
| `src/lib/episodes/cloud.test.ts` | Matched `cloudBase` |
| `src/lib/episodes/published.ts` | Matched `cloudBase` |
| `docs/editor.md` | Documents the UDB key preset |
| `scripts/setup-engine.mjs` | Our build script for Woof. It's part of the engine's corresponding source; the GPL accepts build scripts under a compatible license such as MIT |
| `scripts/engine-files.mjs` | Our helper for the engine's license notices; also shipped in the source archive |
| `scripts/engine-files.test.mjs` | Tests the above |
| `rooms/src/index.ts` | Cloudflare Worker for co-op rooms and online maps |
| `rooms/src/index.test.ts` | Tests the above |
| `rooms/src/limits.ts` | Our own request limits |
| `rooms/src/limits.test.ts` | Tests the above |
| `rooms/src/map-patch.ts` | Our own map patch format |
| `rooms/src/maps.ts` | Online map storage |
| `rooms/src/maps.test.ts` | Tests the above |
| `lint/comment-style.ts` | Our own lint rule |
| `lint/comment-style.test.ts` | Tests the above |
| `lint/docs.test.ts` | Our own docs check |
| `lint/export-style.ts` | Our own lint rule |
| `lint/export-style.test.ts` | Tests the above |
| `lint/import-style.ts` | Our own lint rule |
| `lint/import-style.test.ts` | Tests the above |
| `lint/jsdoc-placement.ts` | Our own lint rule |
| `lint/jsdoc-placement.test.ts` | Tests the above |
| `lint/top-down-order.ts` | Our own lint rule |
| `lint/plugin.ts` | Registers the rules |

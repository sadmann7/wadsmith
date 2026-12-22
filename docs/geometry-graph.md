# Linedefs and sectors as the map's source of truth

Status: prototype, behind a dev-only route. Nothing here changes how the editor stores, compiles or syncs maps today.

## Why

The editor stores a map as rooms: each room is one sector with one outline, optional pillars and lines drawn inside it. A Doom sector is looser than that. One sector can own several separate floors and holes, and a line can have the same sector on both sides. Mappers rely on this for three everyday things:

- **A shared moving floor.** Two platforms that are one sector move together and stop at the same height, worked out from every neighbor of either platform.
- **A remote control sector.** A closed sector somewhere else sets how far that floor travels, as the lowest or highest neighbor, without touching every part of it.
- **A walk-over trigger line.** A line across open floor, with the same sector on both sides, carries the action.

Rooms can't hold the first two, so imports split them: reading Freedoom Phase 2 turns 10,323 sectors into 13,352. The prototype's corpus run below finds 1,663 Freedoom sectors with more than one region.

## The graph

`src/lib/graph/types.ts` holds a map as five keyed collections. Every record has an id that stays with it through every edit. The prototype picks a new id as the highest number in use plus one, so an id freed by a delete can come back. Sync needs ids that never return, so the migration keeps a counter per map.

| Record | Holds | Points to |
|---|---|---|
| Vertex `v…` | x, y in editor space, y running south | |
| Linedef `l…` | flags, special, tag | `from` and `to` vertices, a `front` sidedef, an optional `back` sidedef |
| Sidedef `d…` | upper, lower and middle textures, offsets | one sector |
| Sector `s…` | floor, ceiling, flats, light, special, tag, optional name | |
| Thing `t…` | x, y, angle, type, flags | |

A linedef is directed. Its front side faces the left of `from → to` in editor space, which is Doom's right after `toDoom` flips y. Keeping editor coordinates means the canvas, snapping and agent tools keep their conventions, and the flip stays in one place: the compiler.

A sector owns no geometry. Its shape is whatever sidedefs name it, so a sector can have any number of regions and holes, and two sectors can swap a region by changing one field per side.

### Regions and room outlines

`src/lib/graph/regions.ts` derives shapes from the graph instead of storing them. Each sidedef is a half-edge with its sector on the left. Walking half-edges and taking the sharpest left turn at each vertex traces closed loops. Loops that wind counterclockwise are outlines, clockwise loops are holes, and zero-area loops are lines inside the sector. A hole belongs to the smallest outline around it.

For beginners, a **room** is one region: an outline with its holes. The editor can keep showing rooms, their names and their inspector, while the graph underneath allows several rooms to be one sector. When a sector has more than one region, the prototype draws a dotted link between them, and the inspector says "2 regions".

## Commands

`src/lib/graph/commands.ts` has the editing commands. Each is a pure function from one graph to the next, so one command is one undo step, and undo restores the whole graph, including ids.

| Command | What it does |
|---|---|
| **Draw stroke** | Meets every line it crosses at a new vertex on the whole-unit grid, or at a corner within half a unit, splitting that line and keeping both halves' sides, textures and offsets. Each new segment gets the sector under its midpoint on both sides. A part of a sector it closes off becomes a new sector with the same properties, and the largest part keeps the old id. Empty space it closes off becomes a new sector that looks like a neighbor and opens onto the walls it shares. A stroke that closes nothing stays a line inside the sector, ready for a walk-over action, and one that only runs through empty space isn't kept. The editor shows which will happen while the line is drawn. |
| **Join** | Gives the other sectors' sidedefs to the first sector and deletes the others. Lines between them stay. This is how separate floors become one sector. |
| **Merge** | Join, then remove the lines between the merged sectors and the vertices they leave unused. |
| **Stitch** | Folds a vertex dropped onto another into it. Lines that end up on top of each other fuse into one two-sided line with a side for each sector. In the editor a drop stitches and arrow keys only move. |
| **Move** | Moves vertices, or every vertex of a sector, so all regions of a joined sector move together. |
| **Update** | Changes a sector's or linedef's fields. |

Split, join and merge are the same three operations [Ultimate Doom Builder offers](https://biwa.github.io/udbscript-docs/Map/). Join and merge stay separate because a mapper often wants two floors to act as one and still needs the line between them. In the editor, J merges the selected rooms and Shift+J joins them.

## Fit with the rest of the app

**Compiler.** `src/lib/graph/compile.ts` writes the graph's records in their stored order and derives only nodes, segs, subsectors and blockmap, with the existing `buildNodes` and `buildBlockmap`. Today's room compiler decides directions, sides, door specials and lift control sectors itself. With the graph as the source, those decisions become editing commands that write linedefs and sectors, and the compiler becomes a writer.

**Doors, lifts and switches.** These are room features today, compiled into specials. The prototype reads room maps through the room compiler, so they arrive as the specials and control sectors the game sees. The migration keeps them editable by storing their settings beside the graph, on the sector or linedef they belong to, and having the commands that edit them rewrite the specials. A raw special stays editable, as it is now.

**Sync.** The rooms server merges patches over keyed collections, field by field (`rooms/src/map-patch.ts`). Every graph collection is keyed, and every record is small, so two people moving different vertices or retexturing different sides already merge. Today a room's whole outline is one field, so two edits to one room's corners conflict. With the graph, they don't. A cut touches only the lines it splits and the sides it reassigns. New ids keep the per-client suffix from `nextId`, so two clients drawing at once never pick the same id, and the per-map counter keeps a deleted id from coming back while another client still holds it.

**Live drag.** The prototype previews a drag by rebuilding the graph on each pointer move. The real editor keeps its `live` slots and commits one command on drop, through `src/lib/graph/graph-edits.ts`.

**Agent tools.** Tools that talk about rooms keep working on derived rooms: `listRooms` lists regions with their sector id, and `updateRoom` edits the sector. New tools name sectors, linedefs and sidedefs directly: `joinSectors`, `mergeSectors`, `drawStroke`, `setLinedef`. Every one goes through `createChange`, so a person can undo or cancel it like their own edit. The MCP server opens, edits and saves such maps too, except over a live link.

**Views.** The 3D view and the sound view work out moving floors, doors and noise per sector from the graph, so every region moves and hears together, and sectors no room shows still count as neighbors. A playtest's trail is places on the map, so it reads neither.

**Validation.** Graph checks are about records, not outlines: a side naming a missing sector, a one-sided line with a back, an unclosed sector, crossing lines. The existing checks on heights, textures, things and engine limits move over unchanged in meaning.

## Migration and fallback

1. **Dual read, no writes.** This PR. Room JSON opens as a graph through the room compiler, and graph JSON opens directly. Nothing saves to the browser.
2. **New maps in the graph, old maps untouched.** A project flag chooses the model per map. Room maps keep opening and saving as rooms. The graph format gets version 2 of `wadsmith-map`, so today's reader refuses it with "saved by a different version" instead of misreading it.
3. **Convert on request.** Opening a room map offers to convert it. The conversion keeps the original room JSON beside the graph until the next successful save and reopen, and the File menu can still export the room version, a WAD, or both.
4. **Read-only fallback.** If a graph map fails to load or check, the editor opens the last room version read-only with export, never an empty map.
5. **Retire rooms.** Once every editing path writes the graph, room JSON stays readable and is converted on open.

WAD import skips room reconstruction entirely: `graphFromDoom` keeps every record of the source map.

## What the prototype shows

Run `pnpm dev`, open `/dev/geometry`, or set `NEXT_PUBLIC_GEOMETRY_PROTOTYPE=1` on a production build. The route loads a room map with two raised platforms that share a tag, a walk-over line that lowers them, and a closed control sector inside the east platform.

- **Same output.** For every map fixture in the repo, the room compiler and the graph compiler fed with the converted graph write identical bytes. For all 32 Freedoom Phase 2 maps, imported to rooms, the same holds. Read straight from the WAD, the graph keeps every linedef, sidedef, sector, thing and line vertex of all 32.
- **Same commands.** A cut from wall to wall and a merge back give the same lines and sectors as the room editor's split and join, and so does moving a corner.
- **Shared floor in play.** Saved as rooms, the platforms stop at 0 and −96 because each is its own sector. Joined in the graph, moved, edited, undone twice, saved and reopened, both regions drop to −96 when the player walks over the line, though the control sector touches only one of them.

### Freedoom Phase 2, all 32 maps

| | Source WAD | Rooms after import | Graph |
|---|---:|---:|---:|
| Sectors | 10,323 | 13,352 | 10,323 |
| Linedefs | 76,040 | 75,423 | 76,040 |
| Maps whose records all survive | | 0 | 32 |
| Sectors with more than one region | 1,663 | | 1,663 |

### Cost on the dense-map workloads

`scripts/bench-geometry.mjs` builds the same workloads as the [dense-map benchmark](https://github.com/sadmann7/wadsmith/pull/394): grids of 500 to 10,000 things, and Freedoom MAP12 imported to rooms. It times both models in Node, median of five runs after a warm-up, in milliseconds. The browser part of that benchmark isn't comparable yet, because the prototype has its own canvas.

| MAP12 | Rooms | Graph |
|---|---:|---:|
| Parse saved JSON | 53 | 49 |
| Serialize | 13 | 15 |
| Compile WAD | 1,309 | 1,274 |
| Validate | 562 | no checks yet |
| Change one sector's light | 0.2 | 0.4 |
| Move one vertex | 4.4 | 20.5 |
| Trace every region | | 12.9 |
| Find the sector under a point | | 0.3 |
| Draw a stroke | | 110 |
| Read from the WAD | | 24 |
| Convert from rooms | | 1,481 |

Saving, loading and compiling cost the same. Node building is most of the compile in both. The graph column is the prototype, whose moves and strokes scanned the whole map. `src/lib/graph/graph-index.ts` now keeps a grid of lines, the lines at each vertex and the regions of each sector, derived from the last graph's, so a command reads and traces only what it reaches. On a busier machine that took moving a vertex from 15.5 to 2.5 and drawing a stroke from 128 to 12.1, under the 16 ms frame budget on MAP12. Converting from rooms runs the room compiler once per map and happens only on conversion.

## Recommendation

Migrate. The graph compiles to the same bytes as today, keeps all 10,323 Freedoom sectors where rooms turn them into 13,352, and its keyed records suit the existing patch sync better than outlines do. The risk is breadth, not depth: 55 source files read `map.sectors` as rooms, and the editor's commands, checks and agent tools all need a graph path.

Do it in these threads, in order. Estimates are for one engineer and include tests.

| Thread | Scope | Estimate |
|---|---|---|
| H1. Storage and rooms view | `wadsmith-map` version 2, per-map model flag, convert on request with the room copy kept, read-only fallback, derived rooms for the canvas, inspector and labels | 3–4 weeks |
| H2. Features as graph edits | Doors, lifts, switches, exits, teleports and lift control sectors written as specials and sectors, with their settings stored beside the graph; port `validateMap` and the engine-limit checks | 3–5 weeks |
| H3. Drawing in the editor | Stroke preview, cut, join, merge and stitch on the real canvas with live drag slots; selection, copy, paste, prefabs and transforms on graph records; spatial index | 3–4 weeks |
| H4. Compiler and import | One compiler over the graph; WAD and UDMF import without room reconstruction; delete the room compiler once H2 lands | 1–2 weeks |
| H5. History and sync | Graph patches through `map-patch`, rebase of concurrent edits, id suffixes, the conflict notice naming records | 2–3 weeks |
| H6. Agent tools | Room tools over derived rooms, new sector and linedef tools, MCP and WebMCP docs | 2–3 weeks |
| H7. Views | 3D scene editing, sound, reach and playtest overlays reading the graph | 1–2 weeks |

That is 15–23 weeks in total, with H4, H6 and H7 able to run beside H3 and H5, which brings it to the 12–20 weeks first estimated.

# Sources: vanilla view counter

`src/lib/wad/vanilla-view.ts` counts how much of Doom 1.9's fixed renderer tables one view fills. It was written from the public descriptions below, without reading any renderer source code. Facts only were taken from each source, and no text was copied.

| Source | URL | License |
| --- | --- | --- |
| Doom wiki, "Doom rendering engine" | https://doomwiki.org/wiki/Doom_rendering_engine (read through https://web.archive.org/web/2025/https://doomwiki.org/wiki/Doom_rendering_engine) | CC BY-SA 4.0, facts only, no text copied |
| Doom wiki, "Static limits" | https://doomwiki.org/wiki/Static_limits | CC BY-SA 4.0, facts only, no text copied |
| Doom wiki, "Visplane overflow" | https://doomwiki.org/wiki/Visplane_overflow | CC BY-SA 4.0, facts only, no text copied |
| Doom wiki, "Seg" | https://doomwiki.org/wiki/Seg | CC BY-SA 4.0, facts only, no text copied |
| Doom wiki, "Node" | https://doomwiki.org/wiki/Node | CC BY-SA 4.0, facts only, no text copied |
| Doom wiki, "Sky" | https://doomwiki.org/wiki/Sky | CC BY-SA 4.0, facts only, no text copied |
| Doom wiki, "Player" | https://doomwiki.org/wiki/Player | CC BY-SA 4.0, facts only, no text copied |
| Doom wiki, "Thing types" | https://doomwiki.org/wiki/Thing_types | CC BY-SA 4.0, facts only, no text copied |
| Lee Killough, "The Truth about Visplane Overflows" (1997, postscript 1998) | https://web.archive.org/web/20111113012020/http://rome.ro/lee_killough/editing/visplane.shtml | No license stated, facts only, no text copied |
| Unofficial Doom Specs 1.666 | https://www.gamers.org/dhs/helpdocs/dmsp1666.html | Free to distribute, facts only, no text copied |
| Fabien Sanglard, "Doom engine code review" | https://fabiensanglard.net/doomIphone/doomClassicRenderer.php | No license stated, facts only, no text copied |

doomwiki.org blocks automated fetches, so the wiki pages were read from the Internet Archive's copies.

## Rules and where they come from

| Rule | Source |
| --- | --- |
| Table sizes: 128 visplanes, 256 drawsegs, 32 solidsegs, 320 × 64 openings, 128 vissprites | Static limits |
| Lump layouts for VERTEXES, LINEDEFS, SIDEDEFS, SECTORS, SEGS, SSECTORS, NODES and THINGS; `0xFFFF` means no sidedef | UDS; Seg; Node |
| The root node is the last NODES entry; a child with bit 15 set names a subsector; boxes are top, bottom, left, right | Node |
| A seg's direction field says which sidedef, and so which sector, it faces | Seg |
| The BSP is walked from the root, near child first, by which side of each partition line the eye is on | Doom rendering engine; Sanglard |
| Each child's bounding box is tested before its subtree is walked; a box outside the view or behind already-solid columns is skipped | Sanglard ("bounding boxes ... discard whole chunks"); Doom rendering engine (solid "map" of columns) |
| Solid walls build a list of fully drawn column ranges that clips everything later; the list holds 32 entries | Doom rendering engine; Static limits (MAXSEGS) |
| Every visible wall piece is stored as a drawseg; past 256 the excess pieces are not drawn | Seg ("Drawsegs overflow"); Doom rendering engine |
| A visplane is one floor or ceiling with one height, flat and light level | Doom rendering engine; Killough; Sanglard |
| Compatible planes are found by a linear search of the planes made so far | Killough ("Linear Searching Algorithm") |
| A compatible plane is reused unless a flat was already drawn in a column where the old and new spans overlap; then a new plane is made | Killough ("Merging Algorithm"); Doom rendering engine (concentric squares) |
| Running out of planes is raised while looking a plane up ("R_FindPlane: no more visplanes") | Sanglard; Visplane overflow |
| A sky flat matches any other sky flat whatever its height | Killough ("unless the texture is F_SKY1") |
| `F_SKY1` marks a sky ceiling; the sky is drawn from the top of the view like a wall | Sky |
| Two sectors that both have sky ceilings draw no upper texture between them | Sky ("sky hack") |
| Floors and ceilings count separately, and only when visible from the eye | Killough |
| Two-sided middle textures are drawn later with the sprites | Doom rendering engine (last paragraph of "Drawing things") |
| The drawn segs are kept to clip the edges of sprites | Doom rendering engine |
| Each sector's things are added once, when the walk first reaches that sector; sprites outside the field of view are ignored; past 128 the rest are not drawn | Doom rendering engine ("Drawing things") |
| The eye is 41 units above the floor | Player |
| Teleport landings have no sprite | Thing types (sprite "none") |

## Choices where the sources leave a detail open

Each choice has a test in `src/lib/wad/vanilla-view.test.ts` or `src/lib/wad/view-check.test.ts`.

- **Screen.** The view is 320 columns by 168 rows (the full width above a 32-row status bar), with a 90° field of view and a focal length of 160 columns on both axes. A wall or box covers each column whose centre lies between its two projected edges.
- **Facing.** A seg is drawn only from its front side: the eye must be strictly to the right of the seg's direction.
- **Box test.** The eye inside a box (edges included) always walks it. Otherwise the box's span is the widest angle between its corners, measured from the eye. The box is skipped when that span misses the view, covers no column centre, or sits inside one solid range.
- **Closed lines.** A two-sided line whose back sector's ceiling is at or below the front floor, or whose back floor is at or above the front ceiling, has no opening. It clips like a one-sided wall.
- **Lines with nothing to draw.** A two-sided line with the same floor and ceiling height, flat and light on both sides, and no middle texture, makes no drawseg.
- **Marking planes.** A wall marks the front sector's ceiling when the ceiling differs from the back sector's in height, flat or light (sky ceilings always match each other), and likewise for the floor. A one-sided or closed wall marks both. A floor at or above the eye, and a non-sky ceiling at or below it, are never marked or looked up.
- **Used columns.** A column counts as used by a plane only when some of the plane is still visible in it. That is, the rows between the column's upper and lower clips (the edges already drawn above and below) are not yet covered.
- **Sky light.** A sky plane ignores light as well as height, since the sky is drawn without sector light.
- **Openings.** A visible column of a two-sided wall uses one opening for a middle texture. It uses one more for the top sprite clip when the wall has a middle texture, an upper wall or a marked ceiling. It uses one more for the bottom clip when it has a middle texture, a lower wall or a marked floor.
- **Past the drawseg table.** Pieces past the 256th still count as drawsegs, so the warning shows how far over a view is. Like the drawsegs page says, they draw nothing, so they mark no planes and use no openings.
- **Clip list size.** The solidsegs count is the most ranges the list holds at once, including its two end markers. Ranges that touch are merged.
- **Sprites.** A thing counts when its sector has been reached, its centre is at least 4 units in front of the eye, and its radius, projected at that depth, overlaps the screen. The count is taken on the busiest skill, single player: easy, medium and hard are counted separately and the largest wins. Multiplayer-only things, player and deathmatch starts, unknown types and things whose first state is the null state (no sprite) are left out.
- **Scale cap.** Columns of walls closer than 2.5 units are projected as if 2.5 units away.

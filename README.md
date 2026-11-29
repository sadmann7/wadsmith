# Wadsmith

A Doom map editor for the browser. Draw rooms from above, walk them in a live preview, then press Play to fight in the real engine.

## Setup

You need Node, pnpm, [Emscripten](https://emscripten.org), git, curl and unzip.

```bash
pnpm install
pnpm setup:engine
pnpm dev
```

`setup:engine` compiles a pinned commit of [Woof](https://github.com/fabiangreffrath/woof) to WebAssembly with the changes in `engine/woof.patch`, and downloads a checksummed [Freedoom](https://freedoom.github.io/) release into `public/engine`.

Co-op rooms run on a Cloudflare Worker in `rooms/`. Copy `.env.example` to `.env`, then run `pnpm dev:coop` to start it next to the app and play across browsers or Chrome profiles. Without `NEXT_PUBLIC_ROOMS_URL`, co-op works between tabs of one browser. Players connect directly over WebRTC when their networks allow it, and through the room otherwise.

Set `NEXT_PUBLIC_SITE_URL` to the full public URL, including `https://`, when deploying outside Vercel, so social previews use the right image URLs.

Maps save per browser address. The dev server now uses `localhost:3000`, so a map saved on the old `localhost:5173` address appears only with `pnpm dev -p 5173`, where you can save it to a file.

## Stack

[Next.js](https://nextjs.org), [Tailwind CSS](https://tailwindcss.com) and [UI SDK](https://github.com/vercel-labs/ui) for the app, [Woof](https://github.com/fabiangreffrath/woof) compiled to WebAssembly for the game, and [Cloudflare Workers](https://workers.cloudflare.com) for co-op rooms and online maps.

## Using it

- **Select:** drag corners and things, click a room to edit it, and drag empty space to pan.
- **Draw room:** click corners, then click the first corner or press Enter. The **Shape** menu in the status bar draws a rectangle from two opposite corners, or a polygon of 3 to 24 sides from its middle and one corner. A room drawn against or across a wall shares corners with it, so the two connect. A label by the pointer shows the length and angle of the wall being drawn.
- **Rooms inside rooms:** draw a room inside another for a platform, a pit or an island. Choose **Make pillar** on it to turn it into solid wall, and right-click a pillar to make it a room again or delete it. A wall of an inner room can stay solid towards the room around it from the line's **Flags**.
- **Walls:** right-click a wall and choose **Add corner here** to split it. Drop a corner onto another to join them, and drag a wall in line mode to move both of its corners. A selected wall shows its length and angle, and a dashed line to each room it acts on or the spot its teleporter lands on. A selected room shows the lines that act on it.
- **Lines:** choose **Draw line** and click points inside a room, then click the last one again or press Enter. A line has the room on both sides, so it can hold a see-through middle texture or a walk-over action. Right-click it to delete it.
- **Grid:** the grid menu in the status bar picks a size from 1 to 64 and turns snapping off. Press [ and ] to halve or double it and G to toggle snapping.
- **Your own game:** drop doom.wad, doom2.wad, plutonia.wad or tnt.wad onto the page, or choose **Use your own IWAD** on the featured maps page, and the editor, the texture catalog and the game use it instead of Freedoom. The file stays in your browser. With Doom's own IWAD, episodes play as E1M1 to E4M9 and the checks flag Doom II's monsters and items.
- **Your own textures:** choose **Add textures** in the texture picker, or **Textures** on the featured maps page, and pick a texture WAD or images. An image becomes a wall texture named after its file, matched to the game's palette, and one of 64 by 64 is a flat as well. They show up under **Custom**, and importing a WAD that brings its own textures keeps them. A built WAD carries only the ones its maps use. When a resource repaints some frames of an animated floor, the WAD also carries the game's other frames of it, which the engine needs beside them.
- **Level info:** **Map settings** also picks a map's music and sky from the game's own and takes the text shown after it. Episodes write them, with each map's name and par time, into a UMAPINFO lump that Woof reads.
- **Compatibility:** **Map settings** picks the engine the map is made for: Vanilla, Boom, MBF or MBF21. From Boom up, a line's action menu offers Boom floors, ceilings, doors, locked doors, lifts, stairs and crushers built from their own fields, and a room's behaviour adds damage, secret, friction and wind, with MBF21's kill modes above that. A line or room can still take a raw special number for anything else, and the checks flag numbers and flags past the map's level.
- **Custom things:** add a mod's WAD or a DEHACKED or BEX patch under **Textures** on the featured maps page, and the things it gives editor numbers, MBF21's new ones included, appear under **Custom** in Thing mode with their names, sizes and sprites. A map that uses one builds with the patch and the mod's sprites and sounds, and a map imported with numbers the editor doesn't know keeps them as custom things. The map check warns about a number no added patch defines.
- **Sound:** choose **Show sound** in the View menu to see where a shot from the selected room, or the player start, carries as it does in Doom: through every open gap between rooms, past one sound-blocking line and no further, and not through shut doors unless **Doors open** is on. Rooms that hear it are tinted, and the monsters it wakes are ringed, while deaf ones still need to see you.
- **Vanilla limits:** for a Vanilla map, the editor builds the map in the background a moment after an edit, and its map check, the **Build WAD** dialog, the episode's map list and the agent's `checkMap` warn where the original game would fail: more than 64 scrolling walls, more than 30 lifts or 30 moving ceilings at once, a save bigger than vanilla's buffer on the busiest skill, or more corners, lines, sides, sectors or nodes than it can count. It also looks from spots across the map in eight directions with a port of the original renderer's counting, the way Visplane Explorer does, and warns about the rooms whose views pass 128 visplanes, 256 wall pieces or 32 gaps between walls. **Show** puts the 3D view where the worst one was seen. Woof plays such maps fine.
- **Place:** pick a thing and click inside a room.
- **Switch:** click a solid wall to add a switch, then drag from it to a door.
- **Doors:** draw a thin room between two rooms and turn on **Door** in the inspector. It can open with the use key or a switch, and close again or stay open. Each line into the door can keep the door shut on its side, open it its own way or wear its own face, and **Use on the whole door** paints every face again.
- **Edit modes:** press V, L, S or T to work with vertices, lines, sectors or things.
- **Select:** Shift-click adds a corner, a thing or a whole room to the selection, and Shift-drag selects every corner and thing in a box. In sector mode, drag a selected room to move everything selected with it.
- **Copy and paste:** copy, cut and paste the selected rooms and things with the usual keys, or from the right-click menu. A paste lands at the pointer, in this map or one in another tab, and a room keeps the rooms drawn inside it, the things standing in it and its switches. Duplicate puts a copy beside the original.
- **Transform:** press R or Shift+R to turn the selection a quarter, Shift+H or Shift+V to flip it, or choose **Transform** in the right-click menu to resize it or turn it by any angle. The result lands on the grid.
- **Textures:** right-click a wall and open **Texture** to carry its texture on unbroken along the room's walls, to pick it up and apply it to other walls or a whole room, or to replace it with another everywhere in the map. A room's menu replaces its floor, ceiling or wall texture everywhere the same way.
- **Several rooms:** with more than one room selected, the inspector edits their heights, light and textures together, and shows Mixed where they differ.
- **Prefabs:** choose **Prefabs** in the right-click menu to save the selection under a name and place it again in any map, or press P to place the last one again at the pointer.
- **Map keys:** Alt with a digit from 1 to 9 saves the selection as a group, the digit selects it again and Shift with it adds it to the selection. Z zooms to the selection, and the mouse wheel, = or + and - zoom in and out a step at a time around the pointer, while a trackpad's two-finger scroll pans and a pinch zooms. O turns the selected rooms into doors and back, and Shift+G slopes their floors evenly from the first room picked to the last, with Alt for ceilings or Alt+G to fade their light. Insert places the chosen thing at the pointer in thing mode.
- **Your own keys:** open the shortcut sheet with Ctrl or ⌘ and /, pick **Ultimate Doom Builder** under **Keys** to use its keys for drawing, doors, gradients, find and clearing the selection, or click any key in the Editor, Map and 3D view lists and press a new one. A key given to one action is taken from the one that had it, though the map and the 3D view can each use the same key for their own actions, and the 3D view keeps WASD, Space and C for walking and flying. The keys are kept in this browser.
- **Views:** switch between **Map**, **Split** and **3D**. Drag the divider, or press M to maximize the view under the pointer and return to Split. In Map view, the player view stays docked in the corner; press its bar or choose **Collapse player view** in the View menu to fold it down to the bar.
- **Camera:** drag the camera marker on the map, double-click the map or press C to move the 3D view, and use **Find camera** to center the map on it.
- **3D:** the view draws the sky where a ceiling wears the sky flat, see-through middle textures on open lines, and texture offsets and pegging as the game does. Press O over a door or a lift to see it open or lowered, and again to shut it. Drag a wall to move its texture, holding Shift to carry it along the walls beside it, and turn the mouse wheel over a floor or ceiling to raise or lower it, by 1 with Shift, or with Alt to change its room's brightness. Copy a surface's look with the copy key and paste it on another, paint it on with Alt and a click, or press F to flood it along the joined walls that share the old texture. Shift-click picks several surfaces, and the inspector then spreads a height or a brightness evenly from the first to the last. Click a floor, ceiling, wall, door, switch or thing to select it. Drag floors and ceilings to change height, or pick a texture in the side panel. Choose **Place** to put the chosen thing on a floor, and drag things to move them. Walk with WASD, which stops at walls and climbs steps as a player would, or press G to fly through them. Drag with the right button to look around, as in Blender or Unreal, and press Q to switch between the map and the 3D view. Step through surfaces with N and P, nudge heights with Page Up and Page Down, or with Shift to the next height beside, and nudge a selected thing with Alt and the arrow keys. With a wall selected, the arrow keys move its texture, U and L peg it to the ceiling or floor, Shift+R resets its offsets, and Alt+A lines up its rows with the walls beside it. The middle button pastes the copied look, and with Shift floods it. Keys, the wheel and pasting change every picked surface together. B shows everything at full light and T hides things. F9 plays the map, and Ctrl or ⌘ with F9 plays it from the 3D view.
- **Co-op:** place a Player 2 start, and Player 3 and 4 starts for more players, then press **Co-op** and send the invite link. Guests join from the link without the map, and the host presses Start once everyone is in.
- **Play:** builds a WAD and opens it full size in vanilla Doom mode at 60 frames a second, with sound effects, music and a volume control. Click the game to capture the mouse, then move it to turn and click to fire. Move with WASD, turn with the arrow keys, fire with Space and use with E. Esc releases the mouse and pauses, and a second Esc returns to the editor. In a playtest from the editor, the shield and ghost buttons turn on god mode and no clipping; a run played with them sets no best time. Co-op games and published maps have no cheats.
- **Playtest results:** back in the editor, the map shows where each player walked, took damage, died and picked things up, in the player's color in a co-op game, and the side panel lists the time to the exit, the kills, secrets and items found, and a par to aim for. Hide the layer or clear it from that panel. **Play from here** in the 3D view starts the game where the camera stands, and a note left with N keeps how far into the run it was.

Your map saves in this browser as you edit. Use **File** to start a new map, save a map file, open one again, or download a WAD. **File**, then **Keep online**, also keeps a copy on the room server, so it survives clearing the browser: its edit link opens the map to keep editing on another device, and its view link gives someone their own copy. Everyone who opens the edit link edits the map together: each sees the others' edits as they land and their pointers with their names, and undo takes back your own edits, leaving others' in place. Your IWAD never leaves the browser.

**File**, then **Publish…**, or **Publish** on an episode's page, puts a frozen copy behind a link that opens the game with no editor. The link always plays that version, and publishing again after changes makes a new one. Published maps whose authors chose to list them show under **Published** on the maps page. Textures added from files travel inside the published WAD, so publishing asks first.

## Agents

An agent can build a whole map. Its actions cover rooms, pillars, doors, corners, lines and their actions, flags and sides, textures, things with their flags, switches and notes. Read actions describe the map, list its rooms and things, and return its errors, warnings and balance. An edit that would break the map is refused and changes nothing, a problem with a known fix is fixed on the way, and each edit answers with what the map still needs.

- **In the page:** `window.agent` is the UI SDK agent bridge. `agent.snapshot()` lists the Map component's actions, and `agent.act({ steps: [{ ref: "Map", action: "help" }] })` returns each one with what it takes.
- **From the browser:** in a browser with WebMCP, the editor registers each map action as its own tool, so the browser's agent can edit the open map. In Chrome, turn on `chrome://flags/#enable-webmcp-testing`, then find the tools under DevTools → Application → WebMCP, or drive them with a WebMCP extension such as the Model Context Tool Inspector. Its pointer and a card show each step, Undo all takes the whole request back, and it asks before removing anything or swapping a texture everywhere. What it reads of the map goes to that browser's model provider.
- **Outside the page:** the `wadsmith` MCP server offers the same actions as tools, with `newMap`, `openMap`, `importMap`, `saveMap` and `exportWad` for files. Once `pnpm setup:engine` has run, it checks texture names against Freedoom's. Claude Code picks it up from `.mcp.json`. For another client, run `node --experimental-transform-types scripts/wadsmith-mcp.mjs`, and add `--map file.json` to open that file and save it after every edit. Add `--mod file` for each mod WAD or DEHACKED patch whose numbered things the map places. The agent then names them, places them by `type`, and `exportWad` builds in the patches, sprites and sounds they need. It needs `pnpm setup:engine` first.
- **Several agents at once:** each agent runs its own server, and there are three ways to have them build one map.
  - **One file:** give every server the same `--map`. Each call reads the file again when another server changed it and locks it while its edit is written, so no agent's edit overwrites another's. With `--map` or `--live`, `newMap` and `openMap` need `replace: true` on a map that has work in it, since they erase everyone's.
  - **A part each:** give each server its own `--map`, then have one agent `importMap` the others' files. Parts land where they were drawn, corners that meet join, and `x` and `y` move a part.
  - **Live with people:** put the map online with **File**, **Keep online…**, and start each server with `--live <edit link> --rooms <rooms server>` (or `NEXT_PUBLIC_ROOMS_URL` set) and `--name` for what the others see. Agents and people in the browser then edit the map together through the same link: everyone sees each edit as it lands, and each agent's pointer where it last worked. An edit the server turns away comes back in the agent's next answer.

To build a map from a sentence, open the repo in Claude Code and ask for one:

```text
Use the wadsmith tools to build a small techbase: a start room, a locked
blue door with its key behind a lift, an arena with six imps, and an exit
switch. Check the map, then save it as maps/techbase.json and export
maps/techbase.wad.
```

Open the saved file with **File**, then **Open**, or play the WAD in any Doom engine.

## License

Wadsmith is GPL-2.0-or-later, the same license as Woof, with the text in `LICENSE`. `engine/woof.patch` holds every change to Woof, and the compiled engine is a build of Woof with that patch.

Woof is GPL-2.0-or-later and Freedoom is BSD-licensed. Neither is committed here. `setup:engine` writes their licenses to `public/engine`, and `public/engine/licenses` holds the notices for everything else linked into the engine, including SDL3, Emscripten's runtime, musl, miniz, spng, yyjson and Nuked OPL3. Anything that distributes Wadsmith or the compiled engine has to meet the GPL's terms, including offering the matching source: this repository, the pinned Woof commit and `engine/woof.patch`.

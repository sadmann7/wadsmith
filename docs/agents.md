# Agents

An agent can build a whole map. Its actions cover rooms, pillars, doors, corners, lines and their actions, flags and sides, textures, things with their flags, switches and notes. Read actions describe the map, list its rooms and things, and return its errors, warnings and balance. An edit that would break the map is refused and changes nothing, a problem with a known fix is fixed on the way, and each edit answers with what the map still needs.

- **In the page:** at [wadsmith.com/editor](https://wadsmith.com/editor), `window.agent` is the UI SDK agent bridge. `agent.snapshot()` lists the Map component's actions, and `agent.act({ steps: [{ ref: "Map", action: "help" }] })` returns each one with what it takes.
- **From the browser:** in a browser with WebMCP, the editor at the same address registers each map action as its own tool, so the browser's agent can edit the open map. In Chrome, turn on `chrome://flags/#enable-webmcp-testing`, then find the tools under DevTools → Application → WebMCP, or drive them with a WebMCP extension such as the Model Context Tool Inspector. Its pointer and a card show each step, Undo all takes the whole request back, and it asks before removing anything or swapping a texture everywhere. What it reads of the map goes to that browser's model provider.
- **Outside the page:** the `wadsmith` MCP server offers the same actions as tools, with `newMap`, `openMap`, `importMap`, `saveMap` and `exportWad` for files. Once `pnpm setup:engine` has run, it checks texture names against Freedoom's. Claude Code picks it up from `.mcp.json`. For another client, run `node --experimental-transform-types scripts/wadsmith-mcp.mjs`, and add `--map file.json` to open that file and save it after every edit. Add `--mod file` for each mod WAD or DEHACKED patch whose numbered things the map places. The agent then names them, places them by `type`, and `exportWad` builds in the patches, sprites and sounds they need. It needs `pnpm setup:engine` first.
- **Several agents at once:** each agent runs its own server, and there are three ways to have them build one map.
  - **One file:** give every server the same `--map`. Each call reads the file again when another server changed it and locks it while its edit is written, so no agent's edit overwrites another's. With `--map` or `--live`, `newMap` and `openMap` need `replace: true` on a map that has work in it, since they erase everyone's.
  - **A part each:** give each server its own `--map`, then have one agent `importMap` the others' files. Parts land where they were drawn, corners that meet join, and `x` and `y` move a part.
  - **Live with people:** put the map online with **File**, **Share…** (or **Share** in the top bar), and start each server with `--live <edit link> --rooms <rooms server>` (or `NEXT_PUBLIC_ROOMS_URL` set) and `--name` for what the others see. Agents and people in the browser then edit the map together through the same link: everyone sees each edit as it lands, and each agent's pointer where it last worked. An edit the server turns away comes back in the agent's next answer.

To build a map from a sentence, open the repo in Claude Code and ask for one:

```text
Use the wadsmith tools to build a small techbase: a start room, a locked
blue door with its key behind a lift, an arena with six imps, and an exit
switch. Check the map, then save it as maps/techbase.json and export
maps/techbase.wad.
```

Open the saved file with **File**, then **Open**, or play the WAD in any Doom engine.

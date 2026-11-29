# Wadsmith

A Doom map editor for the browser. Draw rooms from above, walk them in a live preview, then press Play to fight in the real engine.

## Features

- Draw rooms, doors, lifts, switches and things on a 2D map, and edit heights, light and textures in 3D.
- Play the map in [Woof](https://github.com/fabiangreffrath/woof), running in vanilla Doom mode, with up to four players in co-op.
- Export real WADs, from Vanilla up to MBF21, with checks for vanilla's limits.
- Bring your own IWAD, textures and DEHACKED patches. They stay in your browser.
- Edit a map together through a link, or publish it to be played without the editor.
- Let an agent build a map through the in-page bridge, WebMCP or an MCP server.

See [docs/editor.md](docs/editor.md) for how to use the editor and [docs/agents.md](docs/agents.md) for agents.

## Setup

You need Node, pnpm, [Emscripten](https://emscripten.org), git, curl and unzip.

```bash
pnpm install
pnpm setup:engine
pnpm dev
```

`setup:engine` compiles a pinned commit of Woof to WebAssembly with the changes in `engine/woof.patch`, and downloads a checksummed [Freedoom](https://freedoom.github.io/) release into `public/engine`.

Co-op rooms and online maps run on a Cloudflare Worker in `rooms/`. Copy `.env.example` to `.env` and run `pnpm dev:coop` to start it next to the app. Without `NEXT_PUBLIC_ROOMS_URL`, co-op works only between tabs of one browser.

When deploying outside Vercel, set `NEXT_PUBLIC_SITE_URL` to the full public URL so social previews use the right image URLs.

## Stack

[Next.js](https://nextjs.org), [Tailwind CSS](https://tailwindcss.com) and [UI SDK](https://github.com/vercel-labs/ui) for the app, Woof compiled to WebAssembly for the game, and [Cloudflare Workers](https://workers.cloudflare.com) for co-op rooms and online maps.

## License

GPL-2.0-or-later, the same as Woof. See `LICENSE`.

Freedoom is BSD-licensed. Neither Woof nor Freedoom is committed here; `setup:engine` writes their licenses, and the notices for everything else linked into the engine, to `public/engine`. Anything that distributes Wadsmith or the compiled engine must offer the matching source: this repository, the pinned Woof commit and `engine/woof.patch`.

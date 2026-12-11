# DeHackEd tables

Wadsmith reads DEHACKED and BEX patches against the engine's own sprite, state and thing tables. Those tables are GPL code in Woof, so Wadsmith doesn't copy them. The engine build runs a small GPL program from `engine/woof.patch` (`src/wadsmith_tables.c`) that prints them to `public/engine/dehacked-tables.json`, next to `woof.wasm`. The app fetches that file at runtime, or reads it from disk in Node, and parses it in `src/lib/map/dehacked-tables.ts`. Nothing from the engine is linked into the app.

Editor-number facts (sizes, categories, hit points) come from the documents in [thing-info.md](thing-info.md) instead.

## Facts the tests check

`src/lib/map/dehacked.test.ts` takes its expected values from these pages, read for facts only, with no text copied. The Doom Wiki's text is under CC BY-SA 4.0, and its pages were read through the Internet Archive.

| Fact | Source |
| --- | --- |
| Thing 1 is the player, thing 2 the zombieman, 12 the imp, 19 the lost soul, 22 the Cyberdemon, 140 the helper dog. Thing 151 is the first slot past Doom's own. | [dehacked] |
| Frame 157 runs A_Pain and frame 159 A_PlayerScream, the player's second hurting and second dying frames. The player idles on 1 frame, chases on 4, attacks on 2 and hurts on 2, so its idle frame is 157 − 8 = 149. | [dehacked] [player] |
| The player's sprite is PLAY, idling on A and hurting on G. | [player] |
| Frame 174 runs A_Look and is the zombieman's first idling frame. The zombieman's sprite is POSS, idling on A then B, so frame 175 is POSS B. | [dehacked] [zombieman] |
| The imp's sprite is TROO, idling on A. | [imp] |
| The lost soul's sprite is SKUL; it is 16 by 56 with 100 hit points. | [lost-soul] [types] [health] |
| The imp has 60 hit points, the Cyberdemon 4000 and the helper dog 500. | [health] [dog] |
| A number on the left of a `[SPRITES]` line names the sprite at that number, and a name renames that sprite. Sprites past Doom's own start at 145. | [dsdhacked] [dehextra] |

[dehacked]: https://web.archive.org/web/20241213070329/https://doomwiki.org/wiki/DeHackEd "Doom Wiki, DeHackEd, oldid 493830: thing numbers and code pointer frames"
[player]: https://web.archive.org/web/20250114055034/https://doomwiki.org/wiki/Player "Doom Wiki, Player, oldid 485123"
[zombieman]: https://web.archive.org/web/20241229031750/https://doomwiki.org/wiki/Zombieman "Doom Wiki, Zombieman, oldid 473097"
[imp]: https://web.archive.org/web/20241217220715/https://doomwiki.org/wiki/Imp "Doom Wiki, Imp, oldid 495900"
[lost-soul]: https://web.archive.org/web/20241219083329/https://doomwiki.org/wiki/Lost_soul "Doom Wiki, Lost soul, oldid 501761"
[types]: https://web.archive.org/web/20251220093742/https://doomwiki.org/wiki/Thing_types "Doom Wiki, Thing types, oldid 487298"
[health]: https://web.archive.org/web/20250710231153/https://doomwiki.org/wiki/Hit_points "Doom Wiki, Hit point, oldid 517770"
[dog]: https://web.archive.org/web/20250109035649/https://doomwiki.org/wiki/Helper_dog "Doom Wiki, Helper dog, oldid 495595"
[dehextra]: https://web.archive.org/web/20251203143301/https://doomwiki.org/wiki/Dehextra "Doom Wiki, DEHEXTRA: sprites 145 to 244"
[dsdhacked]: https://web.archive.org/web/20251203144008/https://doomwiki.org/wiki/Dsdhacked "Doom Wiki, DSDHacked, oldid 541852"

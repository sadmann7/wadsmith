# Thing facts

`scripts/generate-thing-info.mjs` turns the table below into `src/lib/map/thing-info.ts`: the radius, height, category and spawn health of each thing the engine knows by editor number. Run `node scripts/generate-thing-info.mjs` after changing it.

## Licences

- The Doom Wiki's text is under CC BY-SA 4.0 ([Doom_Wiki:Copyrights](https://doomwiki.org/wiki/Doom_Wiki:Copyrights)). The ZDoom Wiki's text is under the GNU Free Documentation License 1.2, as its page footers say.
- Only facts come from either wiki: editor numbers, sizes, hit points and whether a thing is a monster, pickup or neither. No text, layout or wording is copied. The names below are short labels written for this table.
- The Doom Wiki blocks automated fetches, so its pages were read through the Internet Archive copies given with each link.
- The ZDoom Wiki class pages show GZDoom actor definitions. Only the editor number and the sizes in their summary box were taken.

## Columns

- **Radius** and **Height** are in map units. A blank means no source gives a size, and callers fall back to their own default.
- **Category** is `enemy` for a thing the Doom Wiki's "Thing types" table marks M (monster), `item` for one it marks P (pickup) or W (weapon), and `decor` otherwise. Things from other sources follow the same rule from what their page says they are.
- **Health** is the thing's hit points where a source gives them. Callers use 1000 for the rest.
- **Sources** name links from the list at the end. A range like `14001-14064` stands for every number in it.

## Things

| Number | Thing | Radius | Height | Category | Health | Sources |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Player 1 start | 16 | 56 | decor |  | [types] |
| 2 | Player 2 start | 16 | 56 | decor |  | [types] |
| 3 | Player 3 start | 16 | 56 | decor |  | [types] |
| 4 | Player 4 start | 16 | 56 | decor |  | [types] |
| 5 | Blue keycard | 20 | 16 | item |  | [types] |
| 6 | Yellow keycard | 20 | 16 | item |  | [types] |
| 7 | Spiderdemon | 128 | 100 | enemy | 3000 | [types] [health] |
| 8 | Backpack | 20 | 16 | item |  | [types] |
| 9 | Shotgun guy | 20 | 56 | enemy | 30 | [types] [health] |
| 10 | Bloody mess | 20 | 16 | decor |  | [types] |
| 11 | Deathmatch start | 20 | 56 | decor |  | [types] |
| 12 | Bloody mess 2 | 20 | 16 | decor |  | [types] |
| 13 | Red keycard | 20 | 16 | item |  | [types] |
| 14 | Teleport landing | 20 | 16 | decor |  | [types] |
| 15 | Dead player | 20 | 16 | decor |  | [types] |
| 16 | Cyberdemon | 40 | 110 | enemy | 4000 | [types] [health] |
| 17 | Energy cell pack | 20 | 16 | item |  | [types] |
| 18 | Dead former human | 20 | 16 | decor |  | [types] |
| 19 | Dead former sergeant | 20 | 16 | decor |  | [types] |
| 20 | Dead imp | 20 | 16 | decor |  | [types] |
| 21 | Dead demon | 20 | 16 | decor |  | [types] |
| 22 | Dead cacodemon | 20 | 16 | decor |  | [types] |
| 23 | Dead lost soul (invisible) | 20 | 16 | decor |  | [types] |
| 24 | Pool of blood and flesh | 20 | 16 | decor |  | [types] |
| 25 | Impaled human | 16 | 16 | decor |  | [types] |
| 26 | Twitching impaled human | 16 | 16 | decor |  | [types] |
| 27 | Skull on a pole | 16 | 16 | decor |  | [types] |
| 28 | Five skulls shish kebab | 16 | 16 | decor |  | [types] |
| 29 | Pile of skulls and candles | 16 | 16 | decor |  | [types] |
| 30 | Tall green pillar | 16 | 16 | decor |  | [types] |
| 31 | Short green pillar | 16 | 16 | decor |  | [types] |
| 32 | Tall red pillar | 16 | 16 | decor |  | [types] |
| 33 | Short red pillar | 16 | 16 | decor |  | [types] |
| 34 | Candle | 20 | 16 | decor |  | [types] |
| 35 | Candelabra | 16 | 16 | decor |  | [types] |
| 36 | Short green pillar with beating heart | 16 | 16 | decor |  | [types] |
| 37 | Short red pillar with skull | 16 | 16 | decor |  | [types] |
| 38 | Red skull key | 20 | 16 | item |  | [types] |
| 39 | Yellow skull key | 20 | 16 | item |  | [types] |
| 40 | Blue skull key | 20 | 16 | item |  | [types] |
| 41 | Evil eye | 16 | 16 | decor |  | [types] |
| 42 | Floating skull | 16 | 16 | decor |  | [types] |
| 43 | Burnt tree | 16 | 16 | decor |  | [types] |
| 44 | Tall blue firestick | 16 | 16 | decor |  | [types] |
| 45 | Tall green firestick | 16 | 16 | decor |  | [types] |
| 46 | Tall red firestick | 16 | 16 | decor |  | [types] |
| 47 | Brown stump | 16 | 16 | decor |  | [types] |
| 48 | Tall techno column | 16 | 16 | decor |  | [types] |
| 49 | Hanging victim, twitching | 16 | 68 | decor |  | [types] |
| 50 | Hanging victim, arms out | 16 | 84 | decor |  | [types] |
| 51 | Hanging victim, one-legged | 16 | 84 | decor |  | [types] |
| 52 | Hanging pair of legs | 16 | 68 | decor |  | [types] |
| 53 | Hanging leg | 16 | 52 | decor |  | [types] |
| 54 | Large brown tree | 32 | 16 | decor |  | [types] |
| 55 | Short blue firestick | 16 | 16 | decor |  | [types] |
| 56 | Short green firestick | 16 | 16 | decor |  | [types] |
| 57 | Short red firestick | 16 | 16 | decor |  | [types] |
| 58 | Spectre | 30 | 56 | enemy | 150 | [types] [health] |
| 59 | Hanging victim, arms out | 20 | 84 | decor |  | [types] |
| 60 | Hanging pair of legs | 20 | 68 | decor |  | [types] |
| 61 | Hanging victim, one-legged | 20 | 52 | decor |  | [types] |
| 62 | Hanging leg | 20 | 52 | decor |  | [types] |
| 63 | Hanging victim, twitching | 20 | 68 | decor |  | [types] |
| 64 | Arch-vile | 20 | 56 | enemy | 700 | [types] [health] |
| 65 | Heavy weapon dude | 20 | 56 | enemy | 70 | [types] [health] |
| 66 | Revenant | 20 | 56 | enemy | 300 | [types] [health] |
| 67 | Mancubus | 48 | 64 | enemy | 600 | [types] [health] |
| 68 | Arachnotron | 64 | 64 | enemy | 500 | [types] [health] |
| 69 | Hell knight | 24 | 64 | enemy | 500 | [types] [health] |
| 70 | Burning barrel | 16 | 16 | decor |  | [types] |
| 71 | Pain elemental | 31 | 56 | enemy | 400 | [types] [health] |
| 72 | Commander Keen | 16 | 72 | enemy | 100 | [types] [health] |
| 73 | Hanging victim, guts removed | 16 | 88 | decor |  | [types] |
| 74 | Hanging victim, guts and brain removed | 16 | 88 | decor |  | [types] |
| 75 | Hanging torso, looking down | 16 | 64 | decor |  | [types] |
| 76 | Hanging torso, open skull | 16 | 64 | decor |  | [types] |
| 77 | Hanging torso, looking up | 16 | 64 | decor |  | [types] |
| 78 | Hanging torso, brain removed | 16 | 64 | decor |  | [types] |
| 79 | Pool of blood | 20 | 16 | decor |  | [types] |
| 80 | Pool of blood | 20 | 16 | decor |  | [types] |
| 81 | Pool of brains | 20 | 16 | decor |  | [types] |
| 82 | Super shotgun | 20 | 16 | item |  | [types] |
| 83 | Megasphere | 20 | 16 | item |  | [types] |
| 84 | Wolfenstein SS | 20 | 56 | enemy | 50 | [types] [health] |
| 85 | Tall techno floor lamp | 16 | 16 | decor |  | [types] |
| 86 | Short techno floor lamp | 16 | 16 | decor |  | [types] |
| 87 | Spawn spot | 20 | 32 | decor |  | [types] |
| 88 | Romero's head | 16 | 16 | decor | 250 | [types] [health] |
| 89 | Monster spawner | 20 | 32 | decor |  | [types] |
| 2001 | Shotgun | 20 | 16 | item |  | [types] |
| 2002 | Chaingun | 20 | 16 | item |  | [types] |
| 2003 | Rocket launcher | 20 | 16 | item |  | [types] |
| 2004 | Plasma gun | 20 | 16 | item |  | [types] |
| 2005 | Chainsaw | 20 | 16 | item |  | [types] |
| 2006 | BFG9000 | 20 | 16 | item |  | [types] |
| 2007 | Clip | 20 | 16 | item |  | [types] |
| 2008 | 4 shotgun shells | 20 | 16 | item |  | [types] |
| 2010 | Rocket | 20 | 16 | item |  | [types] |
| 2011 | Stimpack | 20 | 16 | item |  | [types] |
| 2012 | Medikit | 20 | 16 | item |  | [types] |
| 2013 | Supercharge | 20 | 16 | item |  | [types] |
| 2014 | Health bonus | 20 | 16 | item |  | [types] |
| 2015 | Armor bonus | 20 | 16 | item |  | [types] |
| 2018 | Armor | 20 | 16 | item |  | [types] |
| 2019 | Megaarmor | 20 | 16 | item |  | [types] |
| 2022 | Invulnerability | 20 | 16 | item |  | [types] |
| 2023 | Berserk | 20 | 16 | item |  | [types] |
| 2024 | Partial invisibility | 20 | 16 | item |  | [types] |
| 2025 | Radiation shielding suit | 20 | 16 | item |  | [types] |
| 2026 | Computer area map | 20 | 16 | item |  | [types] |
| 2028 | Floor lamp | 16 | 16 | decor |  | [types] |
| 2035 | Exploding barrel | 10 | 42 | decor | 20 | [types] [health] |
| 2045 | Light amplification visor | 20 | 16 | item |  | [types] |
| 2046 | Box of rockets | 20 | 16 | item |  | [types] |
| 2047 | Energy cell | 20 | 16 | item |  | [types] |
| 2048 | Box of bullets | 20 | 16 | item |  | [types] |
| 2049 | Box of shotgun shells | 20 | 16 | item |  | [types] |
| 3001 | Imp | 20 | 56 | enemy | 60 | [types] [health] |
| 3002 | Demon | 30 | 56 | enemy | 150 | [types] [health] |
| 3003 | Baron of Hell | 24 | 64 | enemy | 1000 | [types] [health] |
| 3004 | Zombieman | 20 | 56 | enemy | 20 | [types] [health] |
| 3005 | Cacodemon | 31 | 56 | enemy | 400 | [types] [health] |
| 3006 | Lost soul | 16 | 56 | enemy | 100 | [types] [health] |
| 888 | Helper dog | 12 | 28 | enemy | 500 | [dog] [dog-class] |
| 2016 | Evil sceptre | | | item | | [sceptre] |
| 2017 | Unholy bible | | | item | | [bible] |
| 5001 | Point pusher | | | decor | | [pushers] [pusher-class] |
| 5002 | Point puller | | | decor | | [pushers] [puller-class] |
| 14001-14064 | Ambient sound | | | decor | | [woof] [numbers] |
| 14101-14164 | Music changer | | | decor | | [woof] [musinfo] [numbers] |
| 14165 | Music changer | | | decor | | [music-class] [numbers] |

## Links

[types]: https://web.archive.org/web/20251220093742/https://doomwiki.org/wiki/Thing_types "Doom Wiki, Thing types, oldid 487298"
[health]: https://web.archive.org/web/20250710231153/https://doomwiki.org/wiki/Hit_points "Doom Wiki, Hit point, oldid 517770"
[dog]: https://web.archive.org/web/20250109035649/https://doomwiki.org/wiki/Helper_dog "Doom Wiki, Helper dog, oldid 495595"
[dog-class]: https://web.archive.org/web/20250814173404/https://zdoom.org/wiki/Classes:MBFHelperDog "ZDoom Wiki, MBFHelperDog"
[sceptre]: https://web.archive.org/web/20251209144928/https://zdoom.org/wiki/Classes:EvilSceptre "ZDoom Wiki, EvilSceptre: editor number 2016, a score item"
[bible]: https://web.archive.org/web/20251206145335/https://zdoom.org/wiki/Classes:UnholyBible "ZDoom Wiki, UnholyBible: editor number 2017, a score item"
[pushers]: https://web.archive.org/web/20240909151108/https://doomwiki.org/wiki/Point_pusher "Doom Wiki, Point pusher (redirects to Linedef type), from boomref.txt: things 5001 push and 5002 pull, oldid 468685"
[pusher-class]: https://web.archive.org/web/20250808012915/https://www.zdoom.org/wiki/Classes:PointPusher "ZDoom Wiki, PointPusher: a map spot"
[puller-class]: https://web.archive.org/web/20250114002133/https://zdoom.org/wiki/Classes:PointPuller "ZDoom Wiki, PointPuller: a map spot"
[woof]: https://github.com/fabiangreffrath/woof/blob/master/README.md "Woof README, Capabilities: ambient sounds 14001 to 14064, music changers 14101 to 14164"
[musinfo]: https://web.archive.org/web/20250108153352/https://doomwiki.org/wiki/MUSINFO "Doom Wiki, MUSINFO, oldid 477516"
[music-class]: https://web.archive.org/web/20251212134300/https://zdoom.org/wiki/Classes:MusicChanger "ZDoom Wiki, MusicChanger: editor number 14165"
[numbers]: https://web.archive.org/web/20251212042130/https://zdoom.org/wiki/Standard_editor_numbers "ZDoom Wiki, Standard editor numbers"

# Sources for `src/lib/map/hexen-actions.ts`

`hexen-actions.ts` turns ZDoom-style action specials on UDMF and Hexen-format lines back into Doom and Boom line types, and Hexen-format sector types into Doom ones. Every table in it, and every expected value in `hexen-actions.test.ts`, comes from the documents below. No source code was read for it, and in particular no GZDoom `xlat` file.

## Documents

| Short name | URL | License | Use |
| --- | --- | --- | --- |
| Doom wiki, Linedef type | https://doomwiki.org/wiki/Linedef_type | CC BY-SA 4.0 | Facts only, no text copied |
| Doom wiki, Lift | https://doomwiki.org/wiki/Lift | CC BY-SA 4.0 | Facts only, no text copied |
| Doom wiki, Crusher | https://doomwiki.org/wiki/Crusher | CC BY-SA 4.0 | Facts only, no text copied |
| boomref.txt | BOOM reference v1.3, 4/12/98, as shipped in Boom-derived ports' `docs` folders | No license stated in the file | Facts only, no text copied |
| ZDoom wiki, Action specials | https://zdoom.org/wiki/Action_specials | GNU FDL 1.2 | Facts only, no text copied |
| ZDoom wiki, one page per special | `https://zdoom.org/wiki/<Name>`, for example https://zdoom.org/wiki/Door_Raise | GNU FDL 1.2 | Facts only, no text copied |
| ZDoom wiki, Key types | https://zdoom.org/wiki/Key_types | GNU FDL 1.2 | Facts only, no text copied |
| ZDoom wiki, Crushing mode | https://zdoom.org/wiki/Crushing_mode | GNU FDL 1.2 | Facts only, no text copied |
| ZDoom wiki, Sector special | https://zdoom.org/wiki/Sector_special | GNU FDL 1.2 | Facts only, no text copied |

Both wikis turn away scripted readers, so the pages were read from their Internet Archive copies (`https://web.archive.org/web/2025/<URL>`). Several ZDoom pages end in a "Conversions from linedef types" section. Those sections restate GZDoom's translation tables, so they were skipped and none of their rows was used.

## Units

| Fact | Value | Source |
| --- | --- | --- |
| ZDoom speeds | eighths of a map unit per tic | ZDoom wiki, Door_Raise, Floor_LowerByValue |
| Doom door speed, normal and blazing | 16 and 64 | ZDoom wiki, Door_Raise; Boom's generalized doors move at 2/4/8/16 units per tic and its slow and fast match Doom's (boomref, Section 1.3 and 13) |
| Doom door wait | 150 tics | ZDoom wiki, Door_Raise; boomref, Section 13 notes |
| Close, wait, then open | 30 seconds, 240 octics | Doom wiki and boomref door tables; ZDoom wiki, Generic_Door delay table |
| Doom floor speed, slow and fast | 8 and 32 | ZDoom wiki, Floor_LowerByValue and Generic_Floor |
| Doom ceiling speed, slow | 8 | ZDoom wiki, Generic_Ceiling |
| Doom ceiling speed, fast (types 41, 43, 145, 152) | 16 | boomref and the Doom wiki call these "Fast". The ZDoom wiki gives the fast ceiling speed as 16 for crushers (Generic_Ceiling), and the same 16 is used here; no page gives types 41 and 43 a number |
| Doom crusher speed, slow and fast | 8 and 16 | ZDoom wiki, Generic_Ceiling |
| Crusher stroke | down to 8 above the floor | Doom wiki, Crusher; boomref, Section 5 |
| Crusher damage | 10 every 4 tics | Doom wiki, Crusher; Hexen also damages every 4 tics |
| Crusher slowdown | slow Doom crushers slow down on contact, fast ones don't; Boom's slow and normal generalized ones do | Doom wiki, Crusher; boomref, Section 5 |
| ZDoom crush modes | 0 the game's mode, slowing at speed 8; 1 Doom without slowdown; 2 Hexen, stops on contact; 3 Doom with slowdown | ZDoom wiki, Crushing mode |
| Doom lift speed, normal and blazing | 32 and 64 | Doom wiki, Lift (4 and 8 units per tic); ZDoom wiki, Generic_Lift |
| Doom lift wait | 105 tics, 24 octics | Doom wiki, Lift (3 seconds); ZDoom wiki, Plat_DownWaitUpStay and Generic_Lift |
| Doom lift stops at | the lowest neighbouring floor, no lip | Doom wiki, Linedef type (platform targets) and Lift. Plat_DownWaitUpStay leaves 8 units showing (ZDoom wiki), so Plat_DownWaitUpStayLip with lip 0 is Doom's lift |
| Perpetual lift speed | 8 (1 unit per tic) | Doom wiki, Lift |
| Raise-and-change platform speed | 4 (0.5 units per tic) | Doom wiki, Lift |
| Doom stair speed, slow and fast | 2 and 16 | boomref, Section 6 and 13: generalized stairs move at .25/.5/2/4 units per tic and only generalized stairs have normal and turbo, so Doom's slow and fast are .25 and 2 |
| Light blink | 5 tics bright, 35 dark | Doom wiki, Linedef type (lighting targets) |
| Wall scroller 48 | Scroll_Texture_Left (64, 0) | ZDoom wiki, Scroll_Texture_Left. Type 85 is its rightward twin |
| Boom generalized speeds | floors, ceilings, lifts and crushers 1/2/4/8 units per tic; doors 2/4/8/16; stairs .25/.5/2/4 | boomref, Section 13 notes |
| Boom generalized waits | doors 35/150/300/1050 tics; lifts 35/105/165/350; locked doors 150 | boomref, Section 13 notes |
| Octics for Boom's waits | 8, 34, 69, 240 for doors; 8, 24, ~38, 80 for lifts | ZDoom wiki, Generic_Door and Generic_Lift |
| Generic special arguments | target, flags, kind, lock and type numbering | ZDoom wiki, Generic_Floor, Generic_Ceiling, Generic_Door, Generic_Lift, Generic_Stairs, Generic_Crusher |
| Lock numbers | 1 to 6 the single keys, 100 any, 101 all six, 129 to 134 either key of a colour, 229 one of each colour | ZDoom wiki, Key types and Generic_Door |
| Lock order in Boom's locked doors | 1 red card, 2 blue card, 3 yellow card, then the skulls in the same order | ZDoom wiki, Key types (keys 1 to 6), and the field order `boom.ts` already uses. boomref's field summary in Section 13 lists yellow before blue; this module follows `boom.ts` so that it agrees with the rest of the editor |

Doom's donut speeds and Boom's default TRANMAP opacity aren't given in these documents, so the donut speeds and the TranslucentLine amount aren't compared.

## Line types, row by row

Trigger codes follow the Doom wiki: W walk, S switch, G gun, P push (manual, the door behind the line), 1 once, R repeatable. M marks a line only monsters trigger. `tag` is where the Doom tag goes. Types without a `tag` keep the line's own id as their tag.

| Doom types | Hexen form | Doom facts from | Hexen arguments from |
| --- | --- | --- | --- |
| SR 63, S1 29, WR 90, W1 4 | Door_Raise (tag, 16, 150, 0) | Doom wiki and boomref door tables | ZDoom wiki, Door_Raise |
| PR 1 | Door_Raise (0, 16, 150, tag) | same; Boom gives a push door's tag to lighting (boomref, Section 1.2) | ZDoom wiki, Door_Raise (lighttag) |
| SR 114, S1 111, WR 105, W1 108 | Door_Raise (tag, 64, 150, 0) | same | same |
| PR 117 | Door_Raise (0, 64, 150, tag) | same | same |
| SR 61, S1 103, WR 86, W1 2, GR 46 | Door_Open (tag, 16, 0) | same | ZDoom wiki, Door_Open |
| P1 31 | Door_Open (0, 16, tag) | same | same |
| SR 115, S1 112, WR 106, W1 109 | Door_Open (tag, 64, 0) | same | same |
| P1 118 | Door_Open (0, 64, tag) | same | same |
| SR 42, S1 50, WR 75, W1 3 | Door_Close (tag, 16, 0) | same | ZDoom wiki, Door_Close |
| SR 116, S1 113, WR 107, W1 110 | Door_Close (tag, 64, 0) | same | same |
| SR 196, S1 175, WR 76, W1 16 | Door_CloseWaitOpen (tag, 16, 240, 0) | same | ZDoom wiki, Door_CloseWaitOpen (octics) |
| PR 26, 28, 27 | Door_LockedRaise (0, 16, 150, 130 / 129 / 131, tag) | Doom wiki and boomref locked door tables; Doom's doors take either key of the colour | ZDoom wiki, Door_LockedRaise and Key types |
| P1 32, 33, 34 | Door_LockedRaise (0, 16, 0, 130 / 129 / 131, tag) | same | same (delay 0 stays open) |
| SR 99, 134, 136; S1 133, 135, 137 | Door_LockedRaise (tag, 64, 0, 130 / 129 / 131, 0) | same | same |
| SR 60, S1 23, WR 82, W1 38 | Floor_LowerToLowest (tag, 8) | Doom wiki and boomref floor tables | ZDoom wiki, Floor_LowerToLowest |
| SR 177, S1 159, WR 84, W1 37 | Generic_Floor (tag, 8, 0, 2, 7) | same: lowest floor, texture and type from the numeric model | ZDoom wiki, Generic_Floor (3 + 4 = TxTy, numeric) |
| SR 69, S1 18, WR 128, W1 119 | Floor_RaiseToNearest (tag, 8) | same | ZDoom wiki, Floor_RaiseToNearest |
| SR 132, S1 131, WR 129, W1 130 | Floor_RaiseToNearest (tag, 32) | same | same |
| SR 222, S1 221, WR 220, W1 219 | Floor_LowerToNearest (tag, 8) | same | ZDoom wiki, Floor_LowerToNearest |
| SR 64, S1 101, WR 91, W1 5, G1 24 | Floor_RaiseToLowestCeiling (tag, 8) | same | ZDoom wiki, Floor_RaiseToLowestCeiling |
| SR 65, S1 55, WR 94, W1 56 | Floor_RaiseAndCrushDoom (tag, 8, 10, 0) | same: 8 under the lowest ceiling, crushing | ZDoom wiki, Floor_RaiseAndCrushDoom |
| SR 45, S1 102, WR 83, W1 19 | Floor_LowerToHighest (tag, 8, 128) | same | ZDoom wiki, Floor_LowerToHighest (adjust − 128) |
| SR 70, S1 71, WR 98, W1 36 | Floor_LowerToHighest (tag, 32, 136) | same: 8 above the highest floor, fast | same. The Doom docs don't say what happens when the highest floor is the sector's own, so force_adjust isn't compared |
| SR 180, S1 161, WR 92, W1 58 | Floor_RaiseByValue (tag, 8, 24) | same | ZDoom wiki, Floor_RaiseByValue |
| SR 179, S1 160, WR 93, W1 59 | Floor_RaiseByValueTxTy (tag, 8, 24) | same: trigger model, texture and type | ZDoom wiki, Floor_RaiseByValueTxTy |
| SR 176, S1 158, WR 96, W1 30 | Floor_RaiseByTexture (tag, 8) | same | ZDoom wiki, Floor_RaiseByTexture |
| SR 178, S1 140, WR 147, W1 142 | Floor_RaiseByValue (tag, 8, 512) | same | ZDoom wiki, Floor_RaiseByValue |
| SR 190, S1 189, WR 154, W1 153 | Floor_TransferTrigger (tag) | same: no move, trigger model | ZDoom wiki, Floor_TransferTrigger |
| SR 78, S1 241, WR 240, W1 239 | Floor_TransferNumeric (tag) | same: no move, numeric model | ZDoom wiki, Floor_TransferNumeric |
| SR 43, S1 41, WR 152, W1 145 | Ceiling_LowerToFloor (tag, 16) | Doom wiki and boomref ceiling tables | ZDoom wiki, Ceiling_LowerToFloor |
| SR 186, S1 166, WR 151, W1 40 | Ceiling_RaiseToHighest (tag, 8, 0) | same | ZDoom wiki, Action specials and Ceiling_RaiseToHighest |
| SR 187, S1 167, WR 72, W1 44 | Ceiling_LowerAndCrushDist (tag, 8, 0, 8, 0) | same: 8 above the floor, no crushing | ZDoom wiki, Ceiling_LowerAndCrushDist |
| SR 205, S1 203, WR 201, W1 199 | Ceiling_LowerToLowest (tag, 8) | same | ZDoom wiki, Ceiling_LowerToLowest |
| SR 206, S1 204, WR 202, W1 200 | Ceiling_LowerToHighestFloor (tag, 8) | same | ZDoom wiki, Ceiling_LowerToHighestFloor |
| SR 66, S1 15, WR 148, W1 143 | Plat_UpByValueStayTx (tag, 4, 3) | Doom wiki and boomref platform tables; Doom wiki, Lift | ZDoom wiki, Plat_UpByValueStayTx (height × 8) |
| SR 67, S1 14, WR 149, W1 144 | Plat_UpByValueStayTx (tag, 4, 4) | same. boomref marks these Tx0, but the Doom wiki's Lift page says the raise-by-an-amount platforms keep the sector's type, which is what Plat_UpByValueStayTx does | same |
| SR 68, S1 20, WR 95, W1 22, G1 47 | Plat_RaiseAndStayTx0 (tag, 4, 0) | same | ZDoom wiki, Plat_RaiseAndStayTx0 |
| SR 181, S1 162, WR 87, W1 53 | Plat_PerpetualRaiseLip (tag, 8, 105, 0) | same | ZDoom wiki, Plat_PerpetualRaiseLip |
| SR 182, S1 163, WR 89, W1 54 | Plat_Stop (tag) | same | ZDoom wiki, Plat_Stop |
| SR 62, S1 21, WR 88, W1 10 | Plat_DownWaitUpStayLip (tag, 32, 105, 0, 0) | same | ZDoom wiki, Plat_DownWaitUpStayLip |
| SR 123, S1 122, WR 120, W1 121 | Plat_DownWaitUpStayLip (tag, 64, 105, 0, 0) | same | same |
| SR 211, WR 212 | Plat_ToggleCeiling (tag) | same | ZDoom wiki, Plat_ToggleCeiling |
| SR 184, S1 49, WR 73, W1 25 | Ceiling_CrushAndRaiseDist (tag, 8, 8, 10, 0) | Doom wiki and boomref crusher tables; Doom wiki, Crusher | ZDoom wiki, Ceiling_CrushAndRaiseDist and Crushing mode |
| SR 183, S1 164, WR 77, W1 6 | Ceiling_CrushAndRaiseDist (tag, 8, 16, 10, 0) | same | same |
| SR 185, S1 165, WR 150, W1 141 | Ceiling_CrushAndRaiseSilentDist (tag, 8, 8, 10, 0) | same | ZDoom wiki, Ceiling_CrushAndRaiseSilentDist |
| SR 188, S1 168, WR 74, W1 57 | Ceiling_CrushStop (tag, 0) | same | ZDoom wiki, Ceiling_CrushStop |
| SR 258, S1 7, WR 256, W1 8 | Stairs_BuildUpDoom (tag, 2, 8, 0, 0) | Doom wiki and boomref stair tables | ZDoom wiki, Stairs_BuildUpDoom |
| SR 259, WR 257 | Stairs_BuildUpDoom (tag, 16, 16, 0, 0) | same; only the original fast stairs crush (boomref, Section 6.1) | same |
| S1 127, W1 100 | Stairs_BuildUpDoomCrush (tag, 16, 16, 0, 0) | same | ZDoom wiki, Action specials and Stairs_BuildUpDoomCrush |
| SR 230, S1 229, WR 228, W1 227 | Elevator_RaiseToNearest (tag, 32) | Doom wiki and boomref elevator tables ("Fast") | ZDoom wiki, Elevator_RaiseToNearest |
| SR 234, S1 233, WR 232, W1 231 | Elevator_LowerToNearest (tag, 32) | same | ZDoom wiki, Elevator_LowerToNearest |
| SR 238, S1 237, WR 236, W1 235 | Elevator_MoveToFloor (tag, 32) | same | ZDoom wiki, Elevator_MoveToFloor |
| SR 139, S1 170, WR 79, W1 35 | Light_ChangeToValue (tag, 35) | Doom wiki and boomref lighting tables | ZDoom wiki, Light_ChangeToValue |
| SR 138, S1 171, WR 81, W1 13 | Light_ChangeToValue (tag, 255) | same | same |
| SR 192, S1 169, WR 80, W1 12 | Light_MaxNeighbor (tag) | same | ZDoom wiki, Light_MaxNeighbor |
| SR 194, S1 173, WR 157, W1 104 | Light_MinNeighbor (tag) | same | ZDoom wiki, Light_MinNeighbor |
| SR 193, S1 172, WR 156, W1 17 | Light_StrobeDoom (tag, 5, 35) | same | ZDoom wiki, Light_StrobeDoom |
| S1 11, W1 52, G1 197 | Exit_Normal (0) | Doom wiki and boomref exit tables | ZDoom wiki, Exit_Normal |
| S1 51, W1 124, G1 198 | Exit_Secret (0) | same | ZDoom wiki, Exit_Secret |
| SR 195, S1 174, WR 97, W1 39; MR 126, M1 125 | Teleport (0, tag, 0) | Doom wiki and boomref teleporter tables: fog, sets the angle | ZDoom wiki, Teleport |
| MR 269, M1 268 | Teleport_NoFog (0, 1, tag, 0) | same: silent, sets the angle | ZDoom wiki, Teleport_NoFog (1 uses the exit's angle) |
| SR 210, S1 209, WR 208, W1 207 | Teleport_NoFog (0, 2, tag, 0) | same: silent, keeps the angle | same (2 is Boom's angle handling, bug included) |
| WR 244, W1 243; MR 267, M1 266 | Teleport_Line (0, tag, 0) | same | ZDoom wiki, Teleport_Line |
| WR 263, W1 262; MR 265, M1 264 | Teleport_Line (0, tag, 1) | same: reversed | same |
| SR 191, S1 9, WR 155, W1 146 | Floor_Donut (tag, −, −) | Doom wiki and boomref donut tables | ZDoom wiki, Floor_Donut |
| 48 | Scroll_Texture_Left (64, 0) | Doom wiki, Linedef type | ZDoom wiki, Scroll_Texture_Left |
| 85 | Scroll_Texture_Right (64, 0) | same | ZDoom wiki, Scroll_Texture_Right |
| 255 | Scroll_Texture_Offsets (0) | boomref, Section 12 | ZDoom wiki, Scroll_Texture_Offsets |
| 250, 245, 214 | Scroll_Ceiling (tag, 4 + 0 / 1 / 2) | boomref, Section 12: plain, displacement, accelerative, from the line's length and angle | ZDoom wiki, Scroll_Ceiling (scrollbits) |
| 251, 252, 253; 246, 247, 248; 215, 216, 217 | Scroll_Floor (tag, 4 + 0 / 1 / 2, 0 / 1 / 2) | same: scroll, carry, both | ZDoom wiki, Scroll_Floor |
| 254, 249, 218 | Scroll_Texture_Model (tag, 0 / 1 / 2) | same | ZDoom wiki, Scroll_Texture_Model |
| 213 | Transfer_FloorLight (tag) | boomref, Section 11 | ZDoom wiki, Transfer_FloorLight |
| 261 | Transfer_CeilingLight (tag) | same | ZDoom wiki, Transfer_CeilingLight |
| 242 | Transfer_Heights (tag, 0) | same | ZDoom wiki, Transfer_Heights (0 is Boom's way) |
| 260 | TranslucentLine (tag, −, 0) | same: tag 0 for this line | ZDoom wiki, TranslucentLine |
| 223 | Sector_SetFriction (tag, 0) | boomref, Section 12 | ZDoom wiki, Sector_SetFriction (0 uses the line's length, as Boom does) |
| 224 | Sector_SetWind (tag, −, −, 1) | same | ZDoom wiki, Sector_SetWind (useline 1 is Boom's 224) |
| 225 | Sector_SetCurrent (tag, −, −, 1) | same | ZDoom wiki, Sector_SetCurrent |
| 226 | PointPush_SetForce (tag, 0, −, 1) | same | ZDoom wiki, PointPush_SetForce |

## Monsters

`monsterTypes` lists the Doom types monsters can trigger: the door and lift rows marked "Yes" under Monst in the Doom wiki's and boomref's tables (1, 4, 46, 10, 88), and the walk-over teleporters marked "Yes" under Mon (39, 97, 125, 126, 207, 208, 243, 244, 262 to 269). Monsters don't use switches, so the switched teleporters are left out.

## Generalized lines

Boom's generalized ranges and bit fields come from boomref, Section 13, through the existing `boom.ts`. The Generic_* arguments come from the ZDoom wiki pages listed under Units. Only the Generic_* specials, which the ZDoom wiki describes as Boom's generalized lines, can become generalized lines. Every other special becomes a Doom type or nothing, so a map that doesn't need Boom doesn't start needing it.

## Sector types

From the ZDoom wiki's Sector special page: Hexen-format types 65 to 78, 80 and 81 are Doom's 1 to 17 numbered from 65, and Boom's damage, secret, friction and pusher bits sit three places higher than in Doom-format maps (256, 512, 1024, 2048, 4096). Doom's secret type 9 has no Hexen-format number of its own; it's the secret bit. Types with no Doom counterpart, such as 79 (low friction) and the Heretic, Hexen and Strife ones, and bits above the Boom ones, are dropped.

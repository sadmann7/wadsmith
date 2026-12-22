# Syncing a map that keeps its linedefs and sectors

Status: the rooms server reads graph edits, and the editor sends them, but it still refuses to share a map that keeps its linedefs and sectors unless it was built with `NEXT_PUBLIC_GRAPH_SHARING=1`.

## What the server keeps

A room map online is the whole map, as before. A graph map online is what `storedMap` writes: its name, complevel and notes, and `graph` with its five record collections and whatever else it carries (the rooms it was converted from, the lumps it was read from). The rooms shown for a graph are never stored, so nothing can edit them out of step with it.

A map online is one or the other for good. A whole-map save that would swap rooms for a graph, or back, is answered with 422. To convert a shared map, stop sharing it, convert it and share it again.

## The patch

A graph edit travels inside the patch an edit already is, under `graph`:

```ts
interface GraphPatch {
  set?: Record<Collection, Record<string, Record | null>>; // added whole, or null for removed
  merge?: Record<Collection, Record<string, Fields>>; // changed fields of records that stay
  base?: Record<Collection, Record<string, Fields>>; // what the edit saw
  at: number; // the revision its maker had heard of
  strict?: true; // set on an undo or redo
}
```

`base` holds the old value of every field the patch changes and the whole of every record it removes. It may also name fields the edit only read, which then have to stay as they were for it to land. Fields that only mean something together travel together in `base`: a vertex's or thing's `x` and `y`, and a line's `from`, `to`, `front` and `back`.

`diffGraphs(before, after, at)` makes the patch. The server checks every record against what a graph can hold (known fields, whole numbers in range, texture names of 8 characters) and answers `refused` with `invalid` otherwise, so a field the server doesn't know never lands half-read.

On a graph map the rest of the patch may change only the map's name, complevel and notes, by the rules room maps have. If any of that would be left out because someone changed it first, the whole patch is refused with `clash`.

## What lands

A graph patch lands whole or not at all. The server turns it away, with the records in the way as `collection:id`, when:

| Error | When |
|---|---|
| `clash` | A field in `base` no longer holds that value, or someone else wrote it after `at`. A record to remove changed, or someone else wrote any part of it. A record to add was added, removed or changed by someone else after `at`. A record to change is gone. A name or note in the same patch was changed first. |
| `taken` | A record to add has an id the map already uses for something else. |
| `broken` | Landing it would leave a line on a missing vertex or side, a line that starts where it ends, two lines on one side, or a side facing a missing sector. A fault the map already had doesn't count, but a new one in the same record does. |
| `too-big` | A collection would pass 65,535 records, or the map 5 MB. |
| `stale` | It is `strict` and was made before the server's memory of writes begins, so the server can't tell who wrote what since. |
| `model` | A room edit on a graph map, or a graph edit on a room map. |

A field that already holds what the patch wants never stands in its way, so two people making the same change both land, and an edit sent again changes nothing.

So edits to different records combine, edits to different fields of one record combine, and of two edits to one field the first to reach the server stays. The second is refused whole and its maker is told which linedef or sector it was.

The server remembers who wrote each field, each whole record and any part of each record, and at which revision, from the moment it reads the map from storage. That memory is not stored, and it starts over when the server restarts, when a whole map is saved over the online copy, and once it holds 50,000 entries. An edit made before it starts is checked by value alone, and an undo made before it is refused as `stale`.

## Old and new on each side

| | Server before this | Server with this |
|---|---|---|
| **Browser of today, room map** | As today. | As today. The welcome carries one more field, `graph: 1`, which it doesn't read. |
| **Browser of today, graph map** | The editor never connects (`entry.map.graph` stops it). A browser from before graphs can't parse the map. | The same, and if one did connect, its hello has no `graph`, so the server closes it with the code for a refused link. Any room edit is refused with `model`. |
| **Browser that sends graph edits** | The welcome has no `graph`, so it must not send any: this server would land the room part and drop the graph part unread. | Lands, as above. |

A browser says it reads graph patches with `graph: 1` in its hello, and must send a `client` id, which is how the server tells its writes from everyone else's.

Edits the server has taken wait in its log until they fold into the stored map, at most a second later. A log entry with a graph part is only read by this server. Rolling the server back past this change, once browsers send graph edits, would drop the graph edits of that last second.

## How an editor keeps up

`src/lib/episodes/live.ts` keeps the link, and `src/lib/graph/graph-sync.ts` holds the rules it and the edit history share.

- **Hello.** On a graph map the hello carries `graph: 1`, and graph edits go out only once the welcome carries `graph` too. A welcome without it, or with a map kept as rooms, ends the link as a refused one.
- **Shown map.** The map the server confirmed, with the editor's own unanswered patches applied on top in order, each through `fitGraphPatch`. One that no longer fits is left off, as the server will refuse it. The rooms shown are read from that graph again, and the editor gets the whole map.
- **A refusal.** The patch comes off, its step leaves the edit history, and a notice names the linedefs or sectors from `keys`. It stays up until the next edit made there.
- **Ids.** New records end with the editor's letters, six of them on a graph map, and take a number from a counter that only grows, so an id never returns after a delete.

## Undo

An undo or redo sends the reverse of what the server landed, never of what the editor showed. When a step's edit comes back from the server, the editor compares the map from just before it with the one after it, and that difference is what an undo will send, with `strict`. Three things follow:

- An undo waits, on the map at once but unsent, until the server has answered everything the editor sent before it. Edits made after it wait behind it.
- A step whose edit was refused, or only repeated what someone else had done, has nothing to take back, so it leaves the history. Of a step made of several edits, the ones that landed still go back.
- A step made before the map was shared, or between two links, counts as landed at the revision the link opened with.

The step is dropped, whole, when:

- the editor has heard someone else write any of it since it landed, whatever the value now;
- it no longer fits the map shown;
- the server refuses it, which covers writes the editor hadn't heard of yet.

A welcome or a whole map says what the map is, not who changed it. A step from before one goes out at the revision it landed at, so the server checks every write since. Any other goes out at the latest revision, so an undo still works after the server restarts. An edit that landed just as the link dropped is answered as already taken, and what it changed is read off the map from before the drop. If the link drops again before that answer, each edit is still read off the map from before the drop that ended the first link it went out on, since it may have landed as early as then and no earlier. The undo then counts others' writes from when the edit was made, since an answer that it was taken can also stand for an edit the server refused, so it can be refused when it needn't be. An edit to only the name, complevel or notes has nothing to read off the graph and just counts as landed.

Dropping means the step is gone from the history, and the step before it goes back instead, as on a room map. An undo never lands in part. Undoing an agent's whole request at once is refused on a shared graph map; its steps go back one at a time.

## The model

`graph-sync.tla.ts` drives the real `fitGraphPatch`, `applyGraphPatch`, `noteGraphWrites`, `diffGraphs` and `graphFaults` with TLA-ts. Since the editor side was built, it also drives the editor's own rules from `graph-sync.ts`: `showGraph`, `landStep`, `graphPathsOf`, `markGraphWrites`, `writtenSince`, `restoreGraph` and `restoreRevision`. The queues of `live.ts` and the stacks of the edit history are modeled around them. Two editors, a graph of two sectors and a side, links that deliver each editor's messages in order and in any order between editors, one editor who joins late with a step from before the map was shared and may edit and undo before joining, links that may drop, even before an edit sent again is answered, and come back with the whole map, and a server that may restart once.

It checks that the editors agree with the server once every message has arrived, that neither the server's map nor a shown map ever has a line or side pointing at nothing, that an undo or redo never changes a field someone else wrote last, and that no edit lands on a field someone else changed after it was made while the server remembers who wrote what.

The first run found an undo bringing back a sector another editor had removed: both removed it, the second removal changed nothing, and its undo added the sector again. Adds now check who last added or removed the record.

A later random run found an undo erasing another editor's write: the editor read what its undo would change off the map it showed, where a waiting edit of its own had already set the field, so the undo looked untouched by anyone. A step then kept what it wrote when it was made.

Once links could drop, random runs found another. One editor removed a sector, undid that and removed it again before the server had answered. The undo was refused, because someone else had removed the sector first, so the second removal took nothing away, yet its undo added the sector back.

A review then found four more ways for an undo to go wrong, all from trusting what the editor had shown: a value the server refused, or a map opened before others' edits were heard. The rule under Undo replaced the separate fixes for these, and the model now has the late editor it was missing.

Bounds of the runs on the code and rules as they stand. "Fields" is the light and tag of one sector. "Records" is a second sector's light, its removal, and a side turned to face either.

| Run | Edits | Undos and redos | Drops | Restarts | Result |
|---|---|---|---|---|---|
| Fields, every order | 2 | 1 | 1 | 0 | 59,161 states, complete, no violation |
| Fields, every order | 2 | 1 | 0 | 1 | 29,236 states, complete, no violation |
| Records, every order | 2 | 1 | 0 | 0 | 12,161 states, complete, no violation |
| Records, every order | 2 | 1 | 1 | 0 | 26,906 states, stopped with 11,925 waiting, no violation |
| Records, every order | 2 | 1 | 0 | 1 | 50,358 states, stopped with 1,733 waiting, no violation |
| All seven kinds of edit, some grouped, random orders | 4 | 4 | 2 | 1 | 467 traces of about 32 steps, stopped after 8 minutes, no violation |

The last three rows are samples and prove nothing past what they reached. With undo sending what the editor showed instead of what landed, the random search finds an undo erasing another editor's write within 15 seconds.

## Not covered

- An edit the server refused just as the link dropped, when a later edit from the same browser landed. Sent again, it is answered as already taken, so it comes off the map without a notice. Room maps do the same.
- Geometry. Two edits that each leave the map whole can cross lines or overlap sectors between them, as two room edits can today. The map checks report it.
- An edit that depends on a record it didn't name in `base`.
- The name, complevel and notes of a graph map. They follow the rules room maps have, which compare values, and `strict` doesn't reach them. One someone else set first is kept, with a notice. Undo keeps what the editor heard someone else write, even the same value, but can't tell that from a whole map after a drop.
- What a browser with the map's secret sends as a whole map or as a name or complevel. The server checks its size, as before, not that an editor can read it.

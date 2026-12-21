import {
  applyGraphPatch,
  diffGraphs,
  type GraphPatch,
  graphPatchVersion,
  type LandedGraphPatch,
} from "@rooms/graph-patch";
import {
  applyPatch,
  diffMaps,
  fitPatch,
  getIsEmptyPatch,
  keepNewerEdits,
  type MapPatch,
  maxPatchLength,
  parsePatch,
  randomSuffix,
  suffixPattern,
  withBase,
} from "@rooms/map-patch";

import type { MapGraph } from "@/lib/graph/types";
import type { GameMap, Point } from "@/lib/map/types";

import {
  getFitsGraph,
  type GraphPath,
  graphPathsOf,
  restoreRevision,
  showGraph,
} from "@/lib/graph/graph-sync";
import { graphMap } from "@/lib/graph/rooms-view";
import { setIdSuffix } from "@/lib/map/edit";

export interface LivePeer {
  peer: number;
  name: string;
  at?: Point | null;
}

export interface LivePatch extends MapPatch {
  // Replaying pending edits can hide a matching write from the visible diff.
  received?: { before: GameMap; patch: MapPatch };
  // A map that keeps its linedefs and sectors comes whole, as its rooms are
  // read from its graph again.
  map?: GameMap;
  // The graph records and fields someone else wrote, and at which revision.
  wrote?: { paths: GraphPath[]; revision: number };
  // What came of this browser's own edit to the graph.
  answered?: LiveAnswer;
  // A link opened on a map with a graph, as of this revision.
  opened?: number;
}

export interface LiveAnswer {
  step: number;
  // Set when the edit was an undo or redo of the step.
  direction?: "undo" | "redo";
  // Whether no other edit of the step is still waiting.
  isSettled: boolean;
  // The graph around the edit as the server landed it, or nothing when it
  // was turned away.
  landed?: { before: MapGraph; after: MapGraph; revision: number };
}

// What goes with an edit to a map that keeps its linedefs and sectors.
export interface LiveSendOptions {
  // The undo step the edit belongs to.
  step?: number;
  direction?: "undo" | "redo";
  // Picks the patch an undo or redo sends, once everything before it was
  // answered: the patch and the revision its step landed at, the records in
  // its way, or nothing when the step is gone.
  restore?: () =>
    | { patch: GraphPatch; since?: number }
    | { keys: string[] }
    | undefined;
}

export interface LiveEvents {
  // What changed in the map this browser shows because of someone else, as
  // a patch to apply to it. It can carry a new name.
  onChange: (patch: LivePatch) => void;
  onPeers: (peers: LivePeer[]) => void;
  // The server has every edit this browser made, as of its revision.
  onIdle: (revision: number) => void;
  // The link stopped for good, because its secret no longer edits the map.
  onRefused: () => void;
  // Whether the link is connected, for showing it.
  onConnected: (connected: boolean) => void;
  // The server turned an edit away, which then came off the map shown, or
  // "changed" when it left out fields someone else changed first. On a map
  // that keeps its linedefs and sectors, keys names the records in the way.
  onDropped: (reason: string, keys?: string[]) => void;
}

interface LiveOptions extends LiveEvents {
  url: string;
  secret: string;
  name: string;
  // The map as this browser shows it when the link opens.
  map: GameMap;
  // The revision of the online copy that map was in step with.
  revision?: number;
  connect?: (url: string) => WebSocket;
  // Where the browser says it went offline or came back.
  network?: EventTarget | null;
}

type SentPatch = MapPatch & { graph?: GraphPatch };

interface AwayGraph {
  graph: MapGraph;
  revision: number;
}

interface PendingEdit extends LiveSendOptions {
  id: number;
  patch: SentPatch;
  isSent?: boolean;
  // The map as last heard on the first link the edit went out on, once a
  // whole map came that may already hold the edit.
  away?: AwayGraph;
}

const cursorEveryMs = 100;
const reconnectMs = [1000, 2000, 5000, 10_000, 30_000];
// A link that hears nothing, not even an answer to a ping, for two of these
// is taken as dead, since a socket can stay open after its network is gone.
// Only a server that has answered a ping is held to it.
const pingEveryMs = 10_000;
// The close code the server uses for a link whose secret it refused.
export const refusedCode = 4003;

// The letters that end ids this page makes for an online map. The server
// may hand out others on joining, unlike every other editor's.
let ownSuffix = randomSuffix();
// A map that keeps its linedefs and sectors gets longer ones, since its ids
// must never come back after a delete, even from another page that drew the
// same letters long after this one left.
let ownGraphSuffix = randomSuffix() + randomSuffix();

// Whether ids made from now on are for an online map, which others may add
// to at the same moment.
export function setOnlineIds(isOnline: boolean, { isGraph = false } = {}) {
  const suffix = isGraph ? ownGraphSuffix : ownSuffix;
  setIdSuffix(isOnline ? suffix : "", { isCounting: isGraph });
}

// One browser's live link to a map's online copy. The server orders every
// edit, and this browser shows the map as the server confirmed it with its
// own unconfirmed edits played on top. Others' edits, a reconnect and the map
// sent on joining land on the confirmed map, and its own edits play again.
export function openLiveMap({
  url,
  secret,
  name,
  map,
  revision: openedAt = 0,
  connect = (address) => new WebSocket(address),
  network = typeof window === "undefined" ? null : window,
  ...events
}: LiveOptions) {
  // Names this connection to the server across reconnects, so an edit sent
  // again isn't applied twice, while member keeps the same peer number across
  // reloads and rejoins.
  const client = randomClientId();
  const member = liveMemberId();
  let currentName = name;
  let confirmed: GameMap | null = null;
  let shown = map;
  let revision = openedAt;
  let suffix: string = ownSuffix;
  let sent = 0;
  const pending: PendingEdit[] = [];
  // A map that keeps its linedefs and sectors is sent as graph patches, and
  // only to a server that says it reads them.
  const isGraph = Boolean(map.graph);
  if (isGraph) suffix = ownGraphSuffix;
  let canSendGraph = false;
  let confirmedView: GameMap | null = null;
  // From this revision on every edit was heard as it landed. A whole map
  // brings others' edits without saying whose they are.
  let heardFrom = openedAt;
  let isSkipped = false;
  const peers = new Map<number, LivePeer>();
  let socket: WebSocket | null = null;
  let me = 0;
  let welcomed = false;
  let stopped = false;
  let attempts = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let cursorAt = 0;
  let cursorTimer: ReturnType<typeof setTimeout> | undefined;
  let nextCursor: Point | null = null;
  let pinger: ReturnType<typeof setTimeout> | undefined;
  let isHeard = true;
  let isPonged = false;

  const showPeers = () => events.onPeers([...peers.values()]);
  const post = (message: object) => {
    if (welcomed && socket?.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(message));
    }
  };
  const postPatch = (id: number, patch: SentPatch) => {
    if (isGraph && !canSendGraph) return;
    post({ type: "patch", id, patch });
  };

  // The same as replay, for a map that keeps its linedefs and sectors. Its
  // rooms are read from the graph again whenever the graph shown changes.
  const replayGraph = (
    heard: Pick<LivePatch, "wrote" | "answered" | "received"> = {},
  ) => {
    if (!confirmed?.graph) return;
    let meta = confirmed;
    let graph = confirmed.graph;
    for (const { patch } of pending) {
      const { graph: part, ...rest } = patch;
      // The server lands an edit whole or not at all.
      if (part && !getFitsGraph(graph, part)) continue;
      const kept = keepNewerEdits(rest, meta);
      if (part && kept.isSkipped) continue;
      const fit = fitPatch(meta, kept.patch);
      if ("error" in fit) continue;
      if (part) graph = showGraph(graph, [part]);
      meta = applyPatch(meta, fit.patch);
    }
    const graphChange = diffGraphs(shown.graph ?? {}, graph, 0);
    const isChanged =
      Boolean(graphChange.set || graphChange.merge) ||
      !getIsEmptyPatch(diffMaps(detailsOf(shown), detailsOf(meta))) ||
      meta.name !== shown.name;
    const renamed = meta.name !== shown.name ? (meta.name ?? null) : undefined;
    if (isChanged) shown = graphMap(graph, meta);
    if (!isChanged && !heard.wrote && !heard.answered) return;
    events.onChange({
      ...(renamed !== undefined && { fields: { name: renamed } }),
      ...(isChanged && { map: shown }),
      ...heard,
    });
  };

  // Shows the confirmed map with this browser's edits on top, and hands the
  // editor what that changed.
  const replay = (received?: LivePatch["received"]) => {
    if (isGraph) {
      replayGraph();
      return;
    }
    if (!confirmed) return;
    let next = confirmed;
    // Each waiting edit lands as the server will land it, and one it will
    // turn away is left off.
    for (const { patch } of pending) {
      const fit = fitPatch(next, keepNewerEdits(patch, next).patch);
      if ("patch" in fit) next = applyPatch(next, fit.patch);
    }
    const change = diffMaps(shown, next);
    const renamed = next.name !== shown.name ? (next.name ?? null) : undefined;
    shown = next;
    const patch: MapPatch =
      renamed === undefined
        ? change
        : { ...change, fields: { ...change.fields, name: renamed } };
    if (received) events.onChange({ ...patch, received });
    else if (!getIsEmptyPatch(patch)) events.onChange(patch);
  };

  const idle = () => {
    if (pending.length > 0) return;
    events.onIdle(revision);
    if (isSkipped) {
      isSkipped = false;
      events.onDropped("changed");
    }
  };

  const lost = (opened: WebSocket, code: number) => {
    if (socket !== opened) return;
    socket = null;
    welcomed = false;
    clearTimeout(pinger);
    peers.clear();
    showPeers();
    events.onConnected(false);
    if (stopped) return;
    if (code === refusedCode) {
      stopped = true;
      events.onRefused();
      return;
    }
    const wait = reconnectMs[Math.min(attempts, reconnectMs.length - 1)];
    attempts += 1;
    retry = setTimeout(open, wait);
  };

  const ping = (opened: WebSocket) => {
    pinger = setTimeout(() => {
      if (socket !== opened) return;
      if (!isHeard && isPonged) {
        lost(opened, 1006);
        opened.close();
        return;
      }
      isHeard = false;
      post({ type: "ping" });
      ping(opened);
    }, pingEveryMs);
  };

  const open = () => {
    const opened = connect(url);
    socket = opened;
    welcomed = false;
    opened.addEventListener("open", () =>
      opened.send(
        JSON.stringify({
          type: "hello",
          secret,
          name: currentName,
          client,
          member,
          suffix,
          ...(isGraph && { graph: graphPatchVersion }),
        }),
      ),
    );
    isHeard = true;
    clearTimeout(pinger);
    ping(opened);
    opened.addEventListener("close", (event) => lost(opened, event.code));
    opened.addEventListener("message", (event) => {
      if (socket !== opened) return;
      isHeard = true;
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(String(event.data)) as Record<string, unknown>;
      } catch {
        return;
      }
      if (data.type === "pong") {
        isPonged = true;
      } else if (data.type === "welcome") {
        attempts = 0;
        me = Number(data.peer);
        if (
          typeof data.suffix === "string" &&
          suffixPattern.test(data.suffix)
        ) {
          if (!isGraph) ownSuffix = data.suffix;
          else if (data.suffix.length >= ownGraphSuffix.length) {
            ownGraphSuffix = data.suffix;
          }
          suffix = data.suffix;
        }
        setIdSuffix(suffix, { isCounting: isGraph });
        const heard = { graph: confirmed?.graph, revision };
        takeWhole(data);
        if (revision > heard.revision) noteAway(heard);
        canSendGraph = Number(data.graph) >= graphPatchVersion;
        // An online copy kept as rooms can't take graph patches, and a
        // server that doesn't read them would drop them.
        if (isGraph && (!confirmed?.graph || !canSendGraph)) {
          stopped = true;
          opened.close();
          events.onRefused();
          return;
        }
        peers.clear();
        for (const peer of (data.peers as LivePeer[] | undefined) ?? []) {
          peers.set(peer.peer, { peer: peer.peer, name: peer.name, at: null });
        }
        showPeers();
        welcomed = true;
        post({ type: "ping" });
        events.onConnected(true);
        replay();
        // Edits not confirmed before a drop go again. The server skips any
        // it already took.
        if (isGraph) {
          for (const item of pending) item.isSent = false;
          flush();
        } else for (const { id, patch } of pending) postPatch(id, patch);
        idle();
      } else if (data.type === "join") {
        const peer = Number(data.peer);
        const named = typeof data.name === "string" ? data.name : "";
        peers.set(peer, { peer, name: named, at: null });
        showPeers();
      } else if (data.type === "leave") {
        peers.delete(Number(data.peer));
        showPeers();
      } else if (data.type === "rename") {
        const known = peers.get(Number(data.peer));
        if (!known) return;
        known.name = typeof data.name === "string" ? data.name : "";
        showPeers();
      } else if (data.type === "cursor") {
        const known = peers.get(Number(data.peer));
        if (!known) return;
        known.at = (data.at as Point | null) ?? null;
        showPeers();
      } else if (data.type === "map" && confirmed) {
        // The map was saved whole elsewhere.
        takeWhole(data);
        replay();
      } else if (data.type === "patch" && confirmed && isGraph) {
        const patch = parsePatch(data.patch);
        if (!patch || !confirmed.graph) return;
        revision = Number(data.revision);
        const { graph: landed, ...rest } = patch as SentPatch & {
          graph?: LandedGraphPatch;
        };
        const previous = confirmed;
        const before = confirmed.graph;
        confirmed = applyPatch(confirmed, rest);
        if (landed) {
          confirmed = {
            ...confirmed,
            graph: applyGraphPatch(before, landed),
          };
        }
        confirmedView = null;
        if (Number(data.peer) === me && data.client === client) {
          if (data.skipped === true) isSkipped = true;
          // The server takes edits in order, so none after this one has
          // landed yet.
          for (const item of pending) delete item.away;
          const after = confirmed.graph ?? before;
          replayGraph(
            answerOf(confirm(Number(data.id)), { before, after, revision }),
          );
          flush();
        } else {
          const paths = landed ? graphPathsOf(landed, before) : [];
          replayGraph({
            wrote: { paths, revision },
            ...(!getIsEmptyPatch(rest) && {
              received: { before: previous, patch: rest },
            }),
          });
        }
        idle();
      } else if (data.type === "patch" && confirmed) {
        const patch = parsePatch(data.patch);
        if (!patch) return;
        revision = Number(data.revision);
        const previous = confirmed;
        confirmed = applyPatch(confirmed, patch);
        if (Number(data.peer) === me && data.client === client) {
          confirm(Number(data.id));
          if (data.skipped === true) {
            isSkipped = true;
            replay();
          } else if (pending.length === 0) {
            shown = confirmed;
          }
        } else if (pending.length === 0 && shown === previous) {
          shown = confirmed;
          const forwarded = remoteChange(patch, previous.name, confirmed.name);
          if (!getIsEmptyPatch(forwarded)) events.onChange(forwarded);
        } else replay({ before: previous, patch });
        idle();
      } else if (data.type === "ack") {
        // An edit sent again that the server had already taken.
        revision = Number(data.revision);
        const item = confirm(Number(data.id));
        if (data.skipped === true) isSkipped = true;
        if (isGraph) {
          // An edit to the name, complevel or notes alone landed too, but
          // changed nothing in the graph.
          replayGraph(
            item?.patch.graph ? answerOf(item, landedAway(item)) : {},
          );
          flush();
        } else replay();
        idle();
      } else if (data.type === "refused") {
        // The server didn't take the edit, so it comes off the map shown.
        const item = confirm(Number(data.id));
        if (isGraph) {
          replayGraph(answerOf(item));
          flush();
        } else replay();
        idle();
        const keys = Array.isArray(data.keys)
          ? data.keys.filter((key): key is string => typeof key === "string")
          : undefined;
        // After idle, so the message about it stays up.
        events.onDropped(
          typeof data.error === "string" ? data.error : "",
          ...(isGraph && keys ? [keys] : []),
        );
      }
    });
  };

  const takeWhole = (data: Record<string, unknown>) => {
    const next = Number(data.revision);
    if (next > revision) heardFrom = next;
    revision = next;
    confirmed = data.map as GameMap;
    confirmedView = null;
  };

  const confirm = (id: number): PendingEdit | undefined => {
    const at = pending.findIndex((item) => item.id === id);
    return at >= 0 ? pending.splice(at, 1)[0] : undefined;
  };

  // An edit sent on the link that dropped may have landed on it, and one from
  // an earlier link as early as then.
  const noteAway = ({ graph, revision }: Partial<AwayGraph>) => {
    if (!graph || revision === undefined) return;
    const away = { graph, revision };
    for (const item of pending) if (item.isSent) item.away ??= away;
  };

  // An edit that landed just as the link dropped came back inside the whole
  // map, so what it changed is read off the graph from before. A later map
  // without its change came before it landed or after someone reversed it, so
  // the edits read off that map count others' writes from before this one.
  const landedAway = ({ away, patch }: PendingEdit): LiveAnswer["landed"] => {
    if (!away || !patch.graph) return undefined;
    const before = away.graph;
    const after = showGraph(before, [patch.graph]);
    const later = new Set(pending.flatMap((item) => item.away ?? []));
    for (const other of later) {
      if (other === away) continue;
      const graph = showGraph(other.graph, [patch.graph]);
      const { set, merge } = diffGraphs(other.graph, graph, 0);
      if (!set && !merge) continue;
      other.graph = graph;
      other.revision = Math.min(other.revision, away.revision);
    }
    away.graph = after;
    return { before, after, revision: away.revision };
  };

  const answerOf = (
    item: PendingEdit | undefined,
    landed?: LiveAnswer["landed"],
  ): Pick<LivePatch, "answered"> => {
    if (item?.step === undefined || (landed && !item.patch.graph)) return {};
    const { step, direction } = item;
    const isSettled =
      direction !== undefined ||
      !pending.some((other) => other.step === step && !other.direction);
    return { answered: { step, direction, isSettled, landed } };
  };

  // Sends the waiting graph edits in order. An undo or redo, and what comes
  // after it, waits until everything before it has been answered.
  const flush = () => {
    if (!welcomed) return;
    for (;;) {
      const item = pending.find((other) => !other.isSent);
      if (!item) return;
      if (item.restore) {
        if (item !== pending[0]) return;
        const found = item.restore();
        if (found && "patch" in found) {
          const at = restoreRevision(
            found.since ?? openedAt,
            heardFrom,
            revision,
          );
          item.patch.graph = { ...found.patch, at, strict: true };
          delete item.restore;
        }
        const isTooBig = JSON.stringify(item.patch).length > maxPatchLength;
        if (item.restore || isTooBig) {
          pending.shift();
          replayGraph(answerOf(item));
          if (isTooBig) events.onDropped("too-big");
          else if (found && "keys" in found) {
            events.onDropped("clash", found.keys);
          }
          continue;
        }
      }
      item.isSent = true;
      postPatch(item.id, item.patch);
    }
  };

  const push = (
    made: SentPatch,
    before: GameMap,
    options: LiveSendOptions = {},
  ) => {
    const patch: SentPatch = withBase(made, before);
    // An edit too long to send would close the link on every try, so it is
    // taken back here instead.
    if (JSON.stringify(patch).length > maxPatchLength) {
      if (isGraph) replayGraph(answerOf({ id: 0, patch, ...options }));
      else replay();
      events.onDropped("too-big");
      return;
    }
    sent += 1;
    pending.push({ id: sent, patch, ...options });
    if (isGraph) flush();
    else postPatch(sent, patch);
  };

  const sendGraph = (next: GameMap, options: LiveSendOptions) => {
    const before = shown;
    const graph = diffGraphs(before.graph ?? {}, next.graph ?? {}, revision);
    const details = diffMaps(detailsOf(before), detailsOf(next));
    const hasGraph = Boolean(options.restore || graph.set || graph.merge);
    if (!hasGraph && getIsEmptyPatch(details)) return false;
    shown = { ...next, name: before.name };
    push({ ...details, ...(hasGraph && { graph }) }, before, options);
    return true;
  };

  // The browser knows of a lost network at once, well before pings go
  // unanswered, and a link that comes back needn't wait out the backoff.
  const offline = () => {
    const opened = socket;
    if (!opened) return;
    lost(opened, 1006);
    opened.close();
  };
  const online = () => {
    if (stopped || welcomed) return;
    const waiting = socket;
    socket = null;
    waiting?.close();
    clearTimeout(retry);
    attempts = 0;
    open();
  };
  network?.addEventListener("offline", offline);
  network?.addEventListener("online", online);

  setIdSuffix(suffix, { isCounting: isGraph });
  if (isGraph) events.onChange({ opened: openedAt });
  open();

  return {
    // Sends what changed from the map this browser shows. It returns false
    // when there was nothing to send.
    send(next: GameMap, options: LiveSendOptions = {}) {
      if (isGraph) return sendGraph(next, options);
      const before = shown;
      const patch = diffMaps(shown, next);
      if (getIsEmptyPatch(patch)) return false;
      shown = { ...next, name: shown.name };
      push(patch, before);
      return true;
    },
    // Renames the map for everyone. A map's name isn't part of its edits.
    rename(next: string) {
      if (next === shown.name) return;
      const before = shown;
      shown = { ...before, name: next };
      push({ fields: { name: next } }, before);
    },
    get idle() {
      return pending.length === 0 && welcomed;
    },
    // The map as the server last confirmed it, or null before it answered.
    get confirmed() {
      if (!isGraph || !confirmed?.graph) return confirmed;
      confirmedView ??= graphMap(confirmed.graph, confirmed);
      return confirmedView;
    },
    get revision() {
      return revision;
    },
    // The letters that end the ids this browser makes.
    get suffix() {
      return suffix;
    },
    // Where this browser's pointer is on the map, at most ten times a second.
    cursor(at: Point | null) {
      nextCursor = at;
      if (cursorTimer) return;
      const wait = Math.max(0, cursorAt + cursorEveryMs - Date.now());
      cursorTimer = setTimeout(() => {
        cursorTimer = undefined;
        cursorAt = Date.now();
        post({ type: "cursor", ...(nextCursor ?? { x: null, y: null }) });
      }, wait);
    },
    setName(next: string) {
      currentName = next;
      post({ type: "rename", name: next });
    },
    close() {
      stopped = true;
      network?.removeEventListener("offline", offline);
      network?.removeEventListener("online", online);
      clearTimeout(retry);
      clearTimeout(cursorTimer);
      clearTimeout(pinger);
      socket?.close();
      socket = null;
    },
  };
}

export type LiveMap = ReturnType<typeof openLiveMap>;

// Whether two maps are the same edits, graph and all.
export function getIsSameLiveMap(a: GameMap, b: GameMap) {
  if (!getIsEmptyPatch(diffMaps(a, b))) return false;
  if (!a.graph || !b.graph) return !a.graph && !b.graph;
  const change = diffGraphs(a.graph, b.graph, 0);
  return !change.set && !change.merge;
}

// The address of a map's live connection on the rooms server.
export function liveUrl(roomsUrl: string, id: string) {
  return `${roomsUrl.replace(/^http/, "ws")}/maps/${id}/live`;
}

const liveMemberKey = "wadsmith:live-member";
const clientPattern = /^[0-9a-f]{24}$/;

function liveMemberId() {
  try {
    const stored = globalThis.localStorage?.getItem(liveMemberKey);
    if (stored && clientPattern.test(stored)) return stored;
    const created = randomClientId();
    globalThis.localStorage?.setItem(liveMemberKey, created);
    return created;
  } catch {
    return randomClientId();
  }
}

function randomClientId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

function remoteChange(
  patch: MapPatch,
  beforeName: string | undefined,
  afterName: string | undefined,
): MapPatch {
  let fields = patch.fields;
  if (fields && "name" in fields && beforeName === afterName) {
    const rest = Object.fromEntries(
      Object.entries(fields).filter(([key]) => key !== "name"),
    );
    fields = Object.keys(rest).length > 0 ? rest : undefined;
  }
  return {
    ...(patch.set && { set: patch.set }),
    ...(patch.merge && { merge: patch.merge }),
    ...(fields && { fields }),
    ...(patch.order && { order: patch.order }),
  };
}

// The parts of a map that keeps its linedefs and sectors that travel beside
// its graph, leaving out the name, which goes on its own.
function detailsOf(map: GameMap): Partial<GameMap> {
  return {
    ...(map.complevel && { complevel: map.complevel }),
    ...(map.notes && { notes: map.notes }),
  };
}

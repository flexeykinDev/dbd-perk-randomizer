// Cross-tab/cross-profile pipe between the main app and the OBS overlay
// (see use-obs-mode.ts / components/dbd/obs-overlay.tsx). Two transports,
// layered:
//
// 1. BroadcastChannel (+ a mirrored localStorage write as a "last known
//    state" for an overlay tab opened after the last generate, and a
//    `storage` event listener as a fallback) — same-origin, near-instant,
//    no network round trip. Works great when the overlay is just a second
//    tab in the *same* browser profile as the main tab.
//
// 2. Firebase Realtime Database, keyed by a random per-session "room code"
//    embedded in the OBS Overlay URL (`?room=XXXXXXXX`) — the only
//    transport that can reach OBS Studio's actual Browser Source, which
//    runs its own isolated Chromium profile with no cookies, no
//    localStorage, and no BroadcastChannel shared with the streamer's real
//    browser. This only activates once the streamer has opened the OBS
//    Overlay modal at least once (see peekRoomCode below) — a visitor who
//    never touches that feature never creates a room or writes to Firebase.
import { loadFirebase, type DataSnapshot } from "./firebase";
import type { Lang } from "./i18n";
import type { PerkRole } from "./types";
import { safeGet, safeGetJSON, safeSet, safeSetJSON } from "./safe-storage";

const CHANNEL_NAME = "dbd-randomizer:obs-sync";
const STORAGE_KEY = "dbd-randomizer:obs-last-state";
const ROOM_STORAGE_KEY = "dbd-randomizer:obs-room";
const ROOM_CODE_LENGTH = 8;
// Excludes 0/O/1/I — this shows up in a URL someone may retype by hand into
// OBS, so it's worth avoiding characters that look alike.
const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export interface ObsPerk {
  slug: string;
  icon: string;
  name: { en: string; ru: string };
}

/** A chat vote in progress, for the overlay's bars.
 *
 *  Counts only. The overlay draws what chat has said so far; it has no
 *  business knowing who said it, and a room code is readable by anyone who
 *  has the link. */
export interface ObsVote {
  /** Votes per slot, always all four so a bar is never missing. */
  tally: Record<1 | 2 | 3 | 4, number>;
  /** When the vote closes, so the overlay can show time running out. */
  endsAt: number;
}

export interface ObsSyncPayload {
  role: PerkRole;
  perks: ObsPerk[];
  language: Lang;
  updatedAt: number;
  /** The build's character slug, if one is known — see randomizer-board.tsx's
   *  `shareCharacter` (an explicit character-picker choice, or a killer
   *  build's rolled Power add-ons) for exactly which. Absent when neither
   *  applies (e.g. a survivor build with no character forced). */
  character?: string;
  /** The vote running right now, absent when there is none.
   *
   *  Optional in both directions, and it has to stay that way. An overlay
   *  running an older build simply never reads this key — extra fields in a
   *  JSON payload are not an error — and a current overlay reading a payload
   *  written before this existed sees `undefined` and draws no bars. The
   *  Firebase rules validate only that role/language/updatedAt are present,
   *  so a new key needs no rules change either.
   *
   *  publishObsState round-trips the payload through JSON before writing,
   *  which drops undefined-valued keys — so "no vote" costs nothing in the
   *  database rather than writing a null. */
  vote?: ObsVote;
}

/** How the last Firebase write went.
 *
 *  - `off`     — no room exists, so nothing is being written at all. This
 *                is the normal state for anyone who has never opened the
 *                OBS Overlay modal, and is not a problem to report.
 *  - `syncing` — a write is in flight.
 *  - `synced`  — the last write landed.
 *  - `error`   — the last write was rejected (offline, blocked by an
 *                extension, or database rules misconfigured).
 *
 *  Worth surfacing because the failure is otherwise completely silent: the
 *  BroadcastChannel path keeps working, so the streamer's own preview looks
 *  healthy while the Browser Source in OBS — the thing on stream — quietly
 *  stops updating. */
export type ObsPublishState = "off" | "syncing" | "synced" | "error";

export interface ObsPublishStatus {
  state: ObsPublishState;
  /** When the last write succeeded, so the UI can say how stale it is. */
  lastSyncedAt: number | null;
}

let publishStatus: ObsPublishStatus = { state: "off", lastSyncedAt: null };
const publishListeners = new Set<(status: ObsPublishStatus) => void>();

function setPublishStatus(next: Partial<ObsPublishStatus>): void {
  publishStatus = { ...publishStatus, ...next };
  for (const listener of publishListeners) listener(publishStatus);
}

export function getPublishStatus(): ObsPublishStatus {
  return publishStatus;
}

/** Subscribes to Firebase publish health; returns an unsubscribe. */
export function subscribeToPublishStatus(
  listener: (status: ObsPublishStatus) => void,
): () => void {
  publishListeners.add(listener);
  return () => {
    publishListeners.delete(listener);
  };
}

let channel: BroadcastChannel | null | undefined;

function getChannel(): BroadcastChannel | null {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined")
    return null;
  if (channel === undefined) {
    try {
      channel = new BroadcastChannel(CHANNEL_NAME);
    } catch {
      channel = null;
    }
  }
  return channel;
}

function randomRoomCode(): string {
  const bytes = new Uint8Array(ROOM_CODE_LENGTH);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++)
      bytes[i] = Math.floor(Math.random() * 256);
  }
  return [...bytes]
    .map((b) => ROOM_CODE_ALPHABET[b % ROOM_CODE_ALPHABET.length])
    .join("");
}

/** This browser's OBS room code, if one already exists — never creates one.
 *  publishObsState uses this (not getOrCreateRoomCode) specifically so a
 *  visitor who's never opened the OBS Overlay modal never starts writing to
 *  Firebase on every single generate. */
function peekRoomCode(): string | null {
  const room = safeGet("local", ROOM_STORAGE_KEY);
  return room && validRoom(room) ? room : null;
}

function validRoom(room: string): boolean {
  return room.length === ROOM_CODE_LENGTH && [...room].every((c) => ROOM_CODE_ALPHABET.includes(c));
}

/** This browser's OBS room code, creating and persisting one on first call.
 *  Called from obsOverlayUrl() (lib/use-obs-mode.ts) — opening the OBS
 *  Overlay modal is the one signal we have that this visitor actually wants
 *  the cross-profile bridge. */
export function getOrCreateRoomCode(): string {
  const existing = peekRoomCode();
  if (existing) return existing;
  const code = randomRoomCode();
  safeSet("local", ROOM_STORAGE_KEY, code);
  return code;
}

let publishGeneration = 0;

export function publishObsState(
  payload: Omit<ObsSyncPayload, "updatedAt">,
): void {
  const full: ObsSyncPayload = { ...payload, updatedAt: Date.now() };
  safeSetJSON("local", STORAGE_KEY, full);
  getChannel()?.postMessage(full);

  const room = peekRoomCode();
  if (!room) return;
  const generation = ++publishGeneration;

  // Status set before the SDK is even here: a publish is in flight from the
  // player's point of view the moment they roll, and leaving the row on its
  // previous value until a network import resolves would show "synced" for a
  // build that has not been sent yet.
  setPublishStatus({ state: "syncing" });
  void loadFirebase().then(async (fb) => {
    if (generation !== publishGeneration) return;
    if (!fb) {
      // A room exists but Firebase isn't configured or could not load — the
      // cross-profile bridge silently can't work, which is exactly the case
      // worth naming rather than leaving to look like "connected".
      setPublishStatus({ state: "error" });
      return;
    }
    await publishToRoom(fb, room, full);
    if (generation === publishGeneration) {
      setPublishStatus({ state: "synced", lastSyncedAt: Date.now() });
    }
  }).catch(() => {
    if (generation === publishGeneration) setPublishStatus({ state: "error" });
  });
}

function publishToRoom(
  fb: NonNullable<Awaited<ReturnType<typeof loadFirebase>>>,
  room: string,
  full: ObsSyncPayload,
): Promise<void> {
  const roomRef = fb.ref(fb.db, `obs-rooms/${room}`);
  // Firebase's set() rejects a value tree containing a literal `undefined`
  // *synchronously* — it throws before ever returning the promise the
  // .catch() below attaches to, so an optional field like `character`
  // left as `undefined` (rather than omitted) crashed this as an uncaught
  // exception on every publish with no character, not a caught rejection.
  // JSON round-tripping drops `undefined`-valued keys the same way
  // JSON.stringify always has, which is exactly what Firebase needs here.
  const firebaseSafe = JSON.parse(JSON.stringify(full)) as ObsSyncPayload;
  // Deliberately no onDisconnect(...).remove() here: Firebase fires that on
  // *any* dropped connection — a laptop sleeping, a brief wifi hiccup, even
  // just backgrounding the tab — not just an intentionally closed session,
  // which wiped the overlay's last known build out from under a live stream
  // for a purely transient blip (caught by hand while testing: the room
  // vanished the moment its writer tab's connection cycled, with no way to
  // tell "gone for good" apart from "reconnecting"). A stale-but-present
  // build is a far smaller problem than that, and at a few hundred bytes
  // per room, leaving abandoned rooms in the database costs nothing
  // meaningful at this site's scale.
  return fb.set(roomRef, firebaseSafe);
}

// JSON parsing alone does not ensure the overlay can iterate over the pieces
// or dereference a translated label and the vote tally.
export function readObsPayload(value: unknown, source: "local" | "firebase"): ObsSyncPayload | null {
  if (!value || typeof value !== "object") return null;
  const data = value as Partial<ObsSyncPayload>;
  const { role, language, character, updatedAt, vote } = data;
  // Realtime Database drops empty arrays. An empty build is a valid reset.
  const pieces = source === "firebase" && data.perks == null ? [] : data.perks;
  if ((role !== "killer" && role !== "survivor") ||
      (language !== "en" && language !== "ru") ||
      (character != null && typeof character !== "string") ||
      ((source === "firebase" || updatedAt !== undefined) && !Number.isFinite(updatedAt)) ||
      !Array.isArray(pieces)) return null;

  // Rebuild only the fields we display in a fixed order. The database can
  // return different key ordering and represent a 1-based tally as an array.
  const perks: ObsPerk[] = [];
  for (const piece of pieces) {
    if (typeof piece?.slug !== "string" || typeof piece.icon !== "string" ||
        typeof piece.name?.ru !== "string" || typeof piece.name?.en !== "string") return null;
    const { slug, icon, name: { ru, en } } = piece;
    perks.push({ slug, icon, name: { ru, en } });
  }
  // Legacy local snapshots predate updatedAt.
  const payload: ObsSyncPayload = { role, language, perks, updatedAt: updatedAt ?? 0 };
  if (character != null) payload.character = character;
  if (vote != null) {
    const { endsAt, tally } = vote;
    if (!Number.isFinite(endsAt) ||
        !([1, 2, 3, 4] as const).every((slot) => Number.isFinite(tally?.[slot]))) return null;
    payload.vote = { endsAt, tally: { 1: tally[1], 2: tally[2], 3: tally[3], 4: tally[4] } };
  }
  return payload;
}

export function loadLastObsState(): ObsSyncPayload | null {
  if (typeof window !== "undefined") {
    const room = new URLSearchParams(window.location.search).get("room");
    if (room && room !== peekRoomCode()) return null;
  }
  return readObsPayload(safeGetJSON<unknown>("local", STORAGE_KEY, null), "local");
}

/** @param room The OBS overlay's own room code, read from its URL
 *  (`?room=...#/obs`) — when present, also subscribes to that room's
 *  Firebase path. This is the only transport that can reach the overlay
 *  when it's running in OBS's isolated browser profile. */
export function subscribeObsState(
  callback: (payload: ObsSyncPayload) => void,
  room?: string | null,
): () => void {
  if (typeof window === "undefined") return () => {};

  // A local board should never replace a different streamer's room.
  const local = !room || room === peekRoomCode();
  const ch = local ? getChannel() : null;
  let latest: ObsSyncPayload | null = null;
  let cancelled = false;
  function deliver(payload: ObsSyncPayload | null) {
    if (cancelled || !payload) return;
    // The local mirror, BroadcastChannel and the room can all deliver
    // the same roll. A delayed room snapshot must not undo a newer roll.
    if (latest && payload.updatedAt < latest.updatedAt) return;
    if (latest && payload.updatedAt === latest.updatedAt &&
        JSON.stringify(payload) === JSON.stringify(latest)) return;
    latest = payload;
    callback(payload);
  }
  function handleMessage(e: MessageEvent<ObsSyncPayload>) {
    deliver(readObsPayload(e.data, "local"));
  }
  ch?.addEventListener("message", handleMessage);

  function handleStorage(e: StorageEvent) {
    if (e.key !== STORAGE_KEY || !e.newValue) return;
    try {
      deliver(readObsPayload(JSON.parse(e.newValue), "local"));
    } catch {
      // Ignore a malformed write — the overlay just keeps showing whatever
      // it last had rather than crashing on someone else's bad data.
    }
  }
  if (local) {
    window.addEventListener("storage", handleStorage);
    // A publisher may have rolled between the first render and our listeners.
    deliver(loadLastObsState());
  }

  /* Attached late, for the same reason as in lib/daily-count.ts: the caller
     needs its cleanup synchronously and the SDK arrives when it arrives.
     `stopRoom` is filled in on resolve, and `cancelled` covers the overlay
     unmounting while the import is still in flight — without it the listener
     would attach to a subscription nobody is holding any more. */
  let stopRoom: (() => void) | null = null;
  if (room && validRoom(room)) {
    void loadFirebase().then((fb) => {
      if (!fb || cancelled) return;
      const roomRef = fb.ref(fb.db, `obs-rooms/${room}`);
      const handleValue = (snapshot: DataSnapshot) => {
        deliver(readObsPayload(snapshot.val(), "firebase"));
      };
      fb.onValue(roomRef, handleValue);
      stopRoom = () => fb.off(roomRef, "value", handleValue);
    });
  }

  return () => {
    cancelled = true;
    ch?.removeEventListener("message", handleMessage);
    window.removeEventListener("storage", handleStorage);
    stopRoom?.();
  };
}

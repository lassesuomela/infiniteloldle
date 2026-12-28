import { VersusError } from "../errors";
import { announce } from "./chat";
import { getPlayer, isPlaying, requireHost, RULES, type Room } from "./room";

const holdFor = (room: Room): number =>
  room.phase === "lobby" ? RULES.lobbyHoldMs : RULES.holdMs;

/**
 * Gives the host role to the longest-connected player once the host has gone
 * away for good. A host who is only disconnected keeps it while their spot is held.
 */
export function passHost(room: Room, now: number): void {
  const host = room.players.find((player) => player.id === room.hostId);
  if (host && !host.away && (host.connected || host.heldUntil !== null)) return;
  const next = room.players
    .filter((player) => player.connected)
    .sort((a, b) => a.joinedAt - b.joinedAt)[0];
  if (!next || next.id === room.hostId) return;
  room.hostId = next.id;
  announce(room, now, "host_changed", next.nickname);
}

/** Removes a player from the room, announces it and passes the host on if needed. */
export function removePlayer(
  room: Room,
  userId: number,
  now: number,
  event: "left" | "kicked",
): void {
  const { nickname } = getPlayer(room, userId);
  room.players = room.players.filter((player) => player.id !== userId);
  announce(room, now, event, nickname);
  passHost(room, now);
}

/**
 * Handles a dropped connection. Outside a game the spot is held for a while. In a
 * game, the first drops pause it (up to `RULES.maxPauses` per player). Once a
 * player has used those pauses, or was already away, they go away and the game
 * continues without them.
 */
export function disconnect(room: Room, userId: number, now: number): void {
  const player = getPlayer(room, userId);
  if (!player.connected) return;
  player.connected = false;
  player.ready = false;
  announce(room, now, "disconnected", player.nickname);

  if (!isPlaying(room)) {
    player.heldUntil = now + holdFor(room);
  } else if (player.away || player.pausesUsed >= RULES.maxPauses) {
    player.away = true;
    passHost(room, now);
  } else {
    player.pausesUsed += 1;
    player.heldUntil = now + RULES.holdMs;
    room.pausedAt ??= now;
  }
}

/**
 * Used after a restart. Every player is marked disconnected, and no socket
 * survives a restart, so this is not the players' fault. A running game is paused
 * as of when the room was saved.
 */
export function disconnectAll(room: Room, savedAt: number, now: number): void {
  for (const player of room.players) {
    player.connected = false;
    if (!player.away) player.heldUntil = now + holdFor(room);
  }
  if (isPlaying(room)) room.pausedAt ??= savedAt;
}

/** Brings a player back, which also clears `away`: rejoining a game counts as returning. */
export function reconnect(room: Room, userId: number, now: number): void {
  const player = getPlayer(room, userId);
  if (!player.connected) {
    announce(room, now, "reconnected", player.nickname);
  }
  player.connected = true;
  player.away = false;
  player.heldUntil = null;
}

/**
 * Applies holds that have run out. In a game the player goes away. In the lobby
 * they leave. The host is passed on if anyone changed.
 */
export function expireHeld(room: Room, now: number): void {
  const expired = room.players.filter(
    (player) => player.heldUntil !== null && player.heldUntil <= now,
  );
  for (const player of expired) {
    player.heldUntil = null;
    if (isPlaying(room)) {
      player.away = true;
    } else if (room.phase === "lobby") {
      removePlayer(room, player.id, now, "left");
    }
  }
  if (expired.length > 0) passHost(room, now);
}

/**
 * Host ends a pause now by expiring every held spot.
 *
 * @throws {VersusError} `NOT_HOST`, or `INVALID_STATE` when the game is not paused.
 */
export function forceResume(room: Room, userId: number, now: number): void {
  requireHost(room, userId);
  if (room.pausedAt === null) throw new VersusError("INVALID_STATE");
  for (const player of room.players) {
    if (player.heldUntil !== null) player.heldUntil = now;
  }
  expireHeld(room, now);
}

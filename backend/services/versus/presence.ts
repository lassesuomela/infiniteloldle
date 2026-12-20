import { VersusError } from "../errors";
import { announce } from "./chat";
import { getPlayer, isPlaying, requireHost, RULES, type Room } from "./room";

const holdFor = (room: Room): number =>
  room.phase === "lobby" ? RULES.lobbyHoldMs : RULES.holdMs;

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

// No socket survives a restart, and it isn't the players' fault.
export function disconnectAll(room: Room, savedAt: number, now: number): void {
  for (const player of room.players) {
    player.connected = false;
    if (!player.away) player.heldUntil = now + holdFor(room);
  }
  if (isPlaying(room)) room.pausedAt ??= savedAt;
}

export function reconnect(room: Room, userId: number, now: number): void {
  const player = getPlayer(room, userId);
  if (!player.connected) {
    announce(room, now, "reconnected", player.nickname);
  }
  player.connected = true;
  player.away = false;
  player.heldUntil = null;
}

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

export function forceResume(room: Room, userId: number, now: number): void {
  requireHost(room, userId);
  if (room.pausedAt === null) throw new VersusError("INVALID_STATE");
  for (const player of room.players) {
    if (player.heldUntil !== null) player.heldUntil = now;
  }
  expireHeld(room, now);
}

import type { VersusSettings, VersusSettingChange } from "../../types/versus";
import { VersusError } from "../errors";
import { announce, announceSetting } from "./chat";
import { moveTo } from "./machine";
import { removePlayer } from "./presence";
import {
  findPlayer,
  getPlayer,
  newPlayer,
  requireHost,
  requirePhase,
  RULES,
  type Player,
  type Room,
  type VersusUser,
} from "./room";

/**
 * @throws {VersusError} `GAME_IN_PROGRESS` outside the lobby, or `ROOM_FULL` with
 * the player counts when `maxPlayers` is reached.
 */
export function assertJoinable(room: Room): void {
  if (room.phase !== "lobby") throw new VersusError("GAME_IN_PROGRESS");
  const { length: players } = room.players;
  const { maxPlayers } = room.settings;
  if (players >= maxPlayers) {
    throw new VersusError("ROOM_FULL", { players, maxPlayers });
  }
}

/** Adds a new player to the lobby. Throws the same errors as `assertJoinable`. */
export function join(room: Room, user: VersusUser, now: number): void {
  assertJoinable(room);
  room.players.push(newPlayer(user, now));
  announce(room, now, "joined", user.nickname);
}

/**
 * Host removes another player from the lobby.
 *
 * @throws {VersusError} `NOT_HOST`, `INVALID_STATE` (not in the lobby, or the host
 * kicking themselves), or `PLAYER_NOT_FOUND`.
 */
export function kick(
  room: Room,
  hostId: number,
  targetId: number,
  now: number,
): void {
  requireHost(room, hostId);
  requirePhase(room, "lobby");
  if (targetId === hostId) throw new VersusError("INVALID_STATE");
  if (!findPlayer(room, targetId)) throw new VersusError("PLAYER_NOT_FOUND");
  removePlayer(room, targetId, now, "kicked");
}

/**
 * Host changes lobby settings. Each changed setting is announced in the chat.
 *
 * @throws {VersusError} `NOT_HOST`, `INVALID_STATE`, `TOO_MANY_PLAYERS` when
 * `maxPlayers` is below the current player count, or `SPEED_NEEDS_TIME_LIMIT`.
 */
export function updateSettings(
  room: Room,
  userId: number,
  change: Partial<VersusSettings>,
  now: number,
): void {
  requireHost(room, userId);
  requirePhase(room, "lobby");
  const settings = { ...room.settings, ...change };
  if (settings.maxPlayers < room.players.length) {
    throw new VersusError("TOO_MANY_PLAYERS");
  }
  if (settings.scoring === "speed" && settings.timeLimitSec === null) {
    throw new VersusError("SPEED_NEEDS_TIME_LIMIT");
  }
  const previous = room.settings;
  room.settings = settings;
  for (const setting of Object.keys(settings) as (keyof VersusSettings)[]) {
    announceSetting(room, now, {
      setting,
      before: previous[setting],
      after: settings[setting],
    } as VersusSettingChange);
  }
}

export function setReady(room: Room, userId: number, ready: boolean): void {
  requirePhase(room, "lobby");
  getPlayer(room, userId).ready = ready;
}

const reset = (player: Player): Player => ({
  ...player,
  score: 0,
  solves: 0,
  solveMs: 0,
  ready: false,
  away: false,
  pausesUsed: 0,
});

function clearGame(room: Room): void {
  room.roundNumber = 0;
  room.round = null;
  room.clockAt = null;
  room.pausedAt = null;
  room.history = [];
  room.finalStandings = [];
  room.usedTargets = {};
  room.usedAnswers = [];
  room.endReason = null;
}

/**
 * Host starts a game. Players who left the lobby are dropped now, and each
 * player's score and ready state is reset. Unless `force` is set, every connected
 * player other than the host must be ready.
 *
 * @throws {VersusError} `NOT_HOST`, `INVALID_STATE`, `NOT_ENOUGH_PLAYERS` or
 * `NOT_ALL_READY`.
 */
export function startGame(
  room: Room,
  userId: number,
  force: boolean,
  now: number,
): void {
  requireHost(room, userId);
  requirePhase(room, "lobby");
  const present = room.players.filter((player) => player.connected);
  if (present.length < RULES.minPlayers) {
    throw new VersusError("NOT_ENOUGH_PLAYERS");
  }
  if (!force && present.some((p) => p.id !== room.hostId && !p.ready)) {
    throw new VersusError("NOT_ALL_READY");
  }
  for (const absent of room.players.filter((player) => !player.connected)) {
    announce(room, now, "left", absent.nickname);
  }
  room.players = present.map(reset);
  clearGame(room);
  room.gameNumber += 1;
  moveTo(room, "preparing_round");
}

/**
 * Host sends the room back to the lobby after a game. Disconnected players whose
 * spot is no longer held are dropped. Everyone else keeps their place.
 */
export function returnToLobby(room: Room, userId: number): void {
  requireHost(room, userId);
  moveTo(room, "lobby");
  room.players = room.players
    .filter((player) => player.connected || player.heldUntil !== null)
    .sort((a, b) => a.joinedAt - b.joinedAt)
    .map(reset);
  clearGame(room);
}

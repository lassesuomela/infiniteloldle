import type { TargetAnswer } from "../modes/types";
import type {
  VersusEndReason,
  VersusGuess,
  VersusMode,
} from "../../types/versus";
import { VersusError } from "../errors";
import { announce } from "./chat";
import { moveTo } from "./machine";
import { expireHeld, passHost } from "./presence";
import {
  activePlayers,
  getPlayer,
  isPlaying,
  RULES,
  setClock,
  standings,
  type Room,
  type Round,
} from "./room";

/**
 * Starts a new round in `preparing_round`: counts it, remembers the target so it
 * isn't picked again, and starts the ready timer. The picture is loaded separately.
 */
export function attachRound(
  room: Room,
  round: {
    id: string;
    mode: VersusMode;
    pickedId: number;
    targetRef: number;
    answer: TargetAnswer;
  },
  now: number,
): void {
  const { pickedId, ...picked } = round;
  room.roundNumber += 1;
  room.round = {
    ...picked,
    number: room.roundNumber,
    startsAt: null,
    endsAt: null,
    ready: [],
    guesses: {},
    solves: {},
  };
  (room.usedTargets[round.mode] ??= []).push(pickedId);
  room.usedAnswers.push(round.answer.name);
  setClock(room, now, RULES.readyTimeoutMs);
}

/**
 * Records that a player has the round picture. The round starts once every active
 * player is ready, or when the ready timer runs out. Ignored for a stale round.
 */
export function markReady(room: Room, userId: number, roundId: string): void {
  getPlayer(room, userId);
  const { round } = room;
  if (room.phase !== "preparing_round" || round?.id !== roundId) return;
  if (!round.ready.includes(userId)) round.ready.push(userId);
}

const limitMs = (room: Room): number =>
  room.settings.timeLimitSec === null
    ? RULES.noLimitMs
    : room.settings.timeLimitSec * 1000;

function startRound(room: Room, round: Round, now: number): void {
  moveTo(room, "in_round");
  round.startsAt = now + RULES.countdownMs;
  round.endsAt = round.startsAt + limitMs(room);
  room.clockAt = round.endsAt;
  announce(room, now, "round_started");
}

/** Speed-mode points: 100 for an instant solve, falling linearly to 20 at `limit`. */
export function speedPoints(elapsedMs: number, limit: number): number {
  const left = 1 - Math.min(Math.max(elapsedMs / limit, 0), 1);
  return Math.round(20 + 80 * left);
}

function record(room: Room, round: Round): void {
  room.history.push({
    number: round.number,
    mode: round.mode,
    answer: round.answer,
    results: standings(room.players).map((player) => {
      const solve = round.solves[player.id];
      return {
        playerId: player.id,
        nickname: player.nickname,
        solved: solve !== undefined,
        elapsedMs: solve?.elapsedMs ?? null,
        points: solve?.points ?? 0,
        tries: round.guesses[player.id]?.length ?? 0,
        total: player.score,
      };
    }),
  });
}

function endRound(room: Room, round: Round, now: number): void {
  moveTo(room, "round_end");
  record(room, round);
  setClock(room, now, RULES.nextRoundMs);
  if (round.endsAt !== null && now >= round.endsAt) {
    announce(room, now, "time_up");
  }
}

/**
 * Ends the game. Clears the clock and round and extends any remaining holds to
 * `RULES.holdMs`, so players who are still away can come back and see the results.
 */
export function finish(room: Room, reason: VersusEndReason, now: number): void {
  const { round } = room;
  // Points from a round that was cut short still count, so they are listed.
  if (room.phase === "in_round" && round && Object.keys(round.solves).length) {
    record(room, round);
  }
  moveTo(room, "game_end");
  room.endReason = reason;
  room.finalStandings = standings(room.players).map(
    ({ id, nickname, score }) => ({ playerId: id, nickname, score }),
  );
  room.round = null;
  room.clockAt = null;
  room.pausedAt = null;
  for (const player of room.players) {
    if (player.heldUntil !== null) player.heldUntil = now + RULES.holdMs;
  }
  passHost(room, now);
}

/**
 * Checks that a guess may be made now, and returns the round it belongs to. Doesn't
 * change the room.
 *
 * @throws {VersusError} `NOT_STARTED` before the round is running, `ROUND_OVER`
 * after it ends, `PAUSED`, `ALREADY_SOLVED`, `ALREADY_GUESSED` for a repeat
 * (case-insensitive), or `RATE_LIMITED` once a player hits `RULES.maxGuesses`.
 */
export function checkGuess(
  room: Room,
  userId: number,
  guess: string,
  receivedAt: number,
): Round {
  getPlayer(room, userId);
  if (room.phase === "preparing_round") throw new VersusError("NOT_STARTED");
  const { round } = room;
  if (room.phase !== "in_round" || !round) {
    throw new VersusError("ROUND_OVER");
  }
  if (room.pausedAt !== null) throw new VersusError("PAUSED");
  if (round.startsAt === null || receivedAt < round.startsAt) {
    throw new VersusError("NOT_STARTED");
  }
  if (round.endsAt !== null && receivedAt >= round.endsAt) {
    throw new VersusError("ROUND_OVER");
  }
  if (round.solves[userId]) throw new VersusError("ALREADY_SOLVED");
  const previous = round.guesses[userId] ?? [];
  const name = guess.toLowerCase();
  if (previous.some((entry) => entry.guess.toLowerCase() === name)) {
    throw new VersusError("ALREADY_GUESSED");
  }
  if (previous.length >= RULES.maxGuesses) {
    throw new VersusError("RATE_LIMITED");
  }
  return round;
}

/**
 * Records a guess after `checkGuess` passes. A correct guess scores the player. In
 * first-solve scoring it ends the round for everyone.
 */
export function applyGuess(
  room: Room,
  userId: number,
  entry: VersusGuess,
  receivedAt: number,
  now: number,
): void {
  const round = checkGuess(room, userId, entry.guess, receivedAt);
  (round.guesses[userId] ??= []).push(entry);
  if (!entry.correct) return;

  const player = getPlayer(room, userId);
  const elapsedMs = Math.max(receivedAt - (round.startsAt ?? receivedAt), 0);
  const isSpeed = room.settings.scoring === "speed";
  const points = isSpeed ? speedPoints(elapsedMs, limitMs(room)) : 1;
  round.solves[userId] = { elapsedMs, points };
  player.score += points;
  player.solves += 1;
  player.solveMs += elapsedMs;
  announce(room, now, "solved", player.nickname);
  if (!isSpeed) endRound(room, round, now);
}

function resume(room: Room, now: number): void {
  const paused = now - (room.pausedAt ?? now);
  room.pausedAt = null;
  if (room.clockAt !== null) room.clockAt += paused;
  const { round } = room;
  if (room.phase === "in_round" && round) {
    if (round.startsAt !== null) round.startsAt += paused;
    if (round.endsAt !== null) round.endsAt += paused;
  }
}

/**
 * Moves the game on after anything that changed who is here or what they did.
 * Ends the game when too few players are active and nobody is held, resumes a
 * pause once nobody is held, and starts or ends the round when everyone active
 * has caught up. `mayResume` is false while the server itself isn't ready.
 */
export function settle(room: Room, now: number, mayResume = true): void {
  if (!isPlaying(room)) {
    passHost(room, now);
    return;
  }
  if (!room.players.some((player) => player.heldUntil !== null)) {
    if (activePlayers(room).length < RULES.minPlayers) {
      finish(room, "not_enough_players", now);
      return;
    }
    if (room.pausedAt !== null && mayResume) resume(room, now);
  }
  const { round } = room;
  if (room.pausedAt !== null || !round) return;

  const active = activePlayers(room);
  if (
    room.phase === "preparing_round" &&
    active.every((player) => round.ready.includes(player.id))
  ) {
    startRound(room, round, now);
  } else if (
    room.phase === "in_round" &&
    active.every((player) => round.solves[player.id])
  ) {
    endRound(room, round, now);
  }
}

/**
 * Handles whatever is due: expired holds, settling, and the clock deadline. Called
 * by the room timer. Safe to call early or twice.
 */
export function advanceClock(room: Room, now: number, mayResume = true): void {
  expireHeld(room, now);
  settle(room, now, mayResume);
  if (room.pausedAt !== null || room.clockAt === null || now < room.clockAt) {
    return;
  }
  const { round } = room;
  if (room.phase === "preparing_round" && round) {
    startRound(room, round, now);
  } else if (room.phase === "in_round" && round) {
    endRound(room, round, now);
  } else if (room.phase === "round_end") {
    if (room.roundNumber >= room.settings.rounds) {
      finish(room, "completed", now);
      return;
    }
    moveTo(room, "preparing_round");
    room.round = null;
    room.clockAt = null;
  }
}

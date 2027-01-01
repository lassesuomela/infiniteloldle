import type { TargetAnswer } from "../modes/types";
import type {
  VersusChatEntry,
  VersusEndReason,
  VersusGuess,
  VersusMode,
  VersusPhase,
  VersusRoundSummary,
  VersusSettings,
  VersusStanding,
} from "../../types/versus";
import { VersusError } from "../errors";

/**
 * Limits and timings for versus rooms. Durations are in milliseconds. `maxRooms`
 * is for the whole server and `maxRoomsPerIp` for one address.
 */
export const RULES = {
  maxRooms: 500,
  maxRoomsPerIp: 4,
  minPlayers: 2,
  readyTimeoutMs: 3000,
  countdownMs: 5000,
  nextRoundMs: 15_000,
  // Ends a round when the time limit is off, so a room can't hang.
  noLimitMs: 600_000,
  holdMs: 30_000,
  // A lobby has no clock to stall, and a host who left to share the invite
  // would otherwise lose the room before anyone could use the link.
  lobbyHoldMs: 300_000,
  maxPauses: 2,
  maxGuesses: 250,
  chatHistory: 50,
  // A client is sent the whole room again at least this often, so a piece
  // that was wrongly left out can't stay missing.
  resyncMs: 60_000,
  idleMs: 600_000,
};

export type VersusUser = { id: number; nickname: string };

export type Player = {
  id: number;
  nickname: string;
  joinedAt: number;
  score: number;
  solves: number;
  solveMs: number;
  ready: boolean;
  connected: boolean;
  // Gave up their spot in the running round; rejoining clears it.
  away: boolean;
  // Set while a disconnected player's spot is still held.
  heldUntil: number | null;
  pausesUsed: number;
};

export type Round = {
  id: string;
  number: number;
  mode: VersusMode;
  targetRef: number;
  answer: TargetAnswer;
  startsAt: number | null;
  endsAt: number | null;
  ready: number[];
  guesses: Record<number, VersusGuess[]>;
  solves: Record<number, { elapsedMs: number; points: number }>;
};

export type StoredChatEntry = VersusChatEntry & { hiddenIn: string | null };

/**
 * The state of one room. It lives in memory and is written to Redis as JSON, so
 * it must stay plain data: no Maps, Dates or functions.
 */
export type Room = {
  code: string;
  hostId: number;
  version: number;
  phase: VersusPhase;
  settings: VersusSettings;
  players: Player[];
  gameNumber: number;
  roundNumber: number;
  round: Round | null;
  clockAt: number | null;
  pausedAt: number | null;
  history: VersusRoundSummary[];
  // A copy, so that leaving on the end screen doesn't change the results.
  finalStandings: VersusStanding[];
  chat: StoredChatEntry[];
  chatSeq: number;
  usedTargets: Partial<Record<VersusMode, number[]>>;
  usedAnswers: string[];
  endReason: VersusEndReason | null;
};

export const newPlayer = (user: VersusUser, now: number): Player => ({
  id: user.id,
  nickname: user.nickname,
  joinedAt: now,
  score: 0,
  solves: 0,
  solveMs: 0,
  ready: false,
  connected: true,
  away: false,
  heldUntil: null,
  pausesUsed: 0,
});

export const newRoom = (code: string, host: VersusUser, now: number): Room => ({
  code,
  hostId: host.id,
  version: 0,
  phase: "lobby",
  settings: {
    maxPlayers: 10,
    rounds: 10,
    modes: ["champion", "splash", "ability", "item", "oldItem"],
    timeLimitSec: 90,
    scoring: "first",
    monochrome: false,
    flipped: false,
    simpleResource: false,
    blur: "smooth",
  },
  players: [newPlayer(host, now)],
  gameNumber: 0,
  roundNumber: 0,
  round: null,
  clockAt: null,
  pausedAt: null,
  history: [],
  finalStandings: [],
  chat: [],
  chatSeq: 0,
  usedTargets: {},
  usedAnswers: [],
  endReason: null,
});

export const findPlayer = (room: Room, userId: number): Player | undefined =>
  room.players.find((player) => player.id === userId);

export function getPlayer(room: Room, userId: number): Player {
  const player = findPlayer(room, userId);
  if (!player) throw new VersusError("NOT_IN_ROOM");
  return player;
}

export const activePlayers = (room: Room): Player[] =>
  room.players.filter((player) => player.connected && !player.away);

/**
 * True from the first round being prepared until the game ends. `round_end`
 * counts, so a room between two rounds is not idle.
 */
export const isPlaying = (room: Room): boolean =>
  room.phase === "preparing_round" ||
  room.phase === "in_round" ||
  room.phase === "round_end";

/** @throws {VersusError} `NOT_HOST` when `userId` is not the host. */
export function requireHost(room: Room, userId: number): void {
  if (room.hostId !== userId) throw new VersusError("NOT_HOST");
}

/** @throws {VersusError} `INVALID_STATE` when the room is not in `phase`. */
export function requirePhase(room: Room, phase: VersusPhase): void {
  if (room.phase !== phase) throw new VersusError("INVALID_STATE");
}

/**
 * Sets the next clock deadline `delayMs` after `now`. While paused, the clock is
 * counted from the pause instead, and resuming shifts it forward.
 */
export function setClock(room: Room, now: number, delayMs: number): void {
  room.clockAt = (room.pausedAt ?? now) + delayMs;
}

/**
 * Players ranked by score, then solves, then the fastest total solve time. Returns
 * a sorted copy.
 */
export const standings = (players: Player[]): Player[] =>
  [...players].sort(
    (a, b) => b.score - a.score || b.solves - a.solves || a.solveMs - b.solveMs,
  );

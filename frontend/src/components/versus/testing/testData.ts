import type {
  VersusPlayer,
  VersusRoomView,
  VersusRound,
  VersusRoundResult,
  VersusRoundSummary,
} from "../../../types/versus";

export const player = (
  id: number,
  nickname: string,
  overrides: Partial<VersusPlayer> = {},
): VersusPlayer => ({
  id,
  nickname,
  score: 0,
  isHost: false,
  ready: false,
  status: "connected",
  tries: 0,
  solvedInMs: null,
  ...overrides,
});

export const round = (overrides: Partial<VersusRound> = {}): VersusRound => ({
  id: "round-1",
  number: 1,
  total: 10,
  mode: "champion",
  startsAt: 0,
  asset: null,
  endsAt: 90_000,
  ...overrides,
});

// Player 1 ("Lasse") is the viewer and the host.
export const roomView = (
  overrides: Partial<VersusRoomView> = {},
): VersusRoomView => ({
  code: "QX7K2M9P",
  version: 1,
  serverNow: 0,
  phase: "lobby",
  settings: {
    maxPlayers: 6,
    rounds: 10,
    modes: ["champion", "splash", "ability", "item"],
    timeLimitSec: 90,
    scoring: "speed",
    monochrome: false,
    flipped: false,
    simpleResource: false,
    blur: "smooth",
  },
  players: [player(1, "Lasse", { isHost: true }), player(2, "Mikko")],
  round: null,
  pause: null,
  me: { id: 1, guesses: [], answer: null, points: null },
  nextRoundAt: null,
  history: [],
  finalStandings: [],
  endReason: null,
  chat: [],
  hiddenChatters: [],
  ...overrides,
});

export const result = (
  playerId: number,
  nickname: string,
  overrides: Partial<VersusRoundResult> = {},
): VersusRoundResult => ({
  playerId,
  nickname,
  solved: false,
  elapsedMs: null,
  points: 0,
  tries: 0,
  total: 0,
  ...overrides,
});

export const summary = (
  number: number,
  results: VersusRoundResult[],
  overrides: Partial<VersusRoundSummary> = {},
): VersusRoundSummary => ({
  number,
  mode: "champion",
  answer: { name: "Jinx", key: "Jinx", title: "the Loose Cannon" },
  results,
  ...overrides,
});

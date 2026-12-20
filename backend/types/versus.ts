import type { AbilityFeedback } from "../services/modes/ability";
import type { ChampionFeedback } from "../services/modes/champion";
import type { ItemFeedback } from "../services/modes/item";
import type { OldItemFeedback } from "../services/modes/oldItem";
import type { SplashFeedback } from "../services/modes/splash";
import type { RoundAsset, TargetAnswer } from "../services/modes/types";

export const VERSUS_MODES = [
  "champion",
  "splash",
  "ability",
  "item",
  "oldItem",
] as const;

export type VersusMode = (typeof VERSUS_MODES)[number];
export type VersusScoring = "first" | "speed";

export type VersusPhase =
  "lobby" | "preparing_round" | "in_round" | "round_end" | "game_end";

export type VersusEndReason =
  "completed" | "not_enough_players" | "content_unavailable";

export type VersusSettings = {
  maxPlayers: number;
  rounds: number;
  modes: VersusMode[];
  // null turns the limit off.
  timeLimitSec: 60 | 90 | 120 | null;
  scoring: VersusScoring;
};

export type VersusFeedback =
  | ChampionFeedback
  | SplashFeedback
  | AbilityFeedback
  | ItemFeedback
  | OldItemFeedback;

export type VersusGuess = {
  guess: string;
  correct: boolean;
  feedback: VersusFeedback;
};

export type VersusRoundResult = {
  playerId: number;
  nickname: string;
  solved: boolean;
  elapsedMs: number | null;
  points: number;
  tries: number;
  total: number;
};

export type VersusRoundSummary = {
  number: number;
  mode: VersusMode;
  answer: TargetAnswer;
  results: VersusRoundResult[];
};

export type VersusSystemEvent =
  | "joined"
  | "left"
  | "kicked"
  | "host_changed"
  | "settings_changed"
  | "round_started"
  | "solved"
  | "time_up"
  | "disconnected"
  | "reconnected";

export type VersusChatEntry = { id: number; at: number } & (
  | { kind: "message"; playerId: number; nickname: string; text: string }
  | {
      kind: "system";
      event: VersusSystemEvent;
      nickname: string | null;
      round: number | null;
    }
);

export type VersusPlayerView = {
  id: number;
  nickname: string;
  score: number;
  isHost: boolean;
  ready: boolean;
  status: "connected" | "disconnected" | "away";
  tries: number;
  solvedInMs: number | null;
};

export type VersusRoomView = {
  code: string;
  version: number;
  serverNow: number;
  phase: VersusPhase;
  settings: VersusSettings;
  players: VersusPlayerView[];
  round: {
    id: string;
    number: number;
    total: number;
    mode: VersusMode;
    // null while waiting for every player to load the round.
    startsAt: number | null;
    // null when there is no time limit.
    endsAt: number | null;
  } | null;
  pause: {
    since: number;
    resumesAt: number;
    waitingFor: { playerId: number; nickname: string; until: number }[];
  } | null;
  me: {
    id: number;
    guesses: VersusGuess[];
    // Set once this player has solved the current round.
    answer: TargetAnswer | null;
  };
  nextRoundAt: number | null;
  // Filled between rounds and after the game.
  history: VersusRoundSummary[];
  endReason: VersusEndReason | null;
  chat: VersusChatEntry[];
  // Authors of messages hidden until this player solves the round.
  hiddenChatters: string[];
};

export type VersusRoundAsset = {
  roundId: string;
  mode: VersusMode;
  asset: RoundAsset;
};

export type VersusErrorCode =
  | "UNAUTHORIZED"
  | "INVALID_PAYLOAD"
  | "RATE_LIMITED"
  | "ROOM_NOT_FOUND"
  | "ROOM_FULL"
  | "GAME_IN_PROGRESS"
  | "SERVER_FULL"
  | "NOT_IN_ROOM"
  | "NOT_HOST"
  | "INVALID_STATE"
  | "PLAYER_NOT_FOUND"
  | "TOO_MANY_PLAYERS"
  | "NOT_ENOUGH_PLAYERS"
  | "NOT_ALL_READY"
  | "SPEED_NEEDS_TIME_LIMIT"
  | "NOT_STARTED"
  | "ROUND_OVER"
  | "PAUSED"
  | "ALREADY_SOLVED"
  | "ALREADY_GUESSED"
  | "UNKNOWN_GUESS"
  | "INTERNAL";

export type VersusAck<Data = object> =
  | ({ ok: true } & Data)
  | {
      ok: false;
      error: VersusErrorCode;
      players?: number;
      maxPlayers?: number;
    };

export type ServerToClientEvents = {
  "room:state": (view: VersusRoomView) => void;
  "round:asset": (payload: VersusRoundAsset) => void;
  "room:removed": (payload: { reason: "kicked" }) => void;
  "session:replaced": () => void;
};

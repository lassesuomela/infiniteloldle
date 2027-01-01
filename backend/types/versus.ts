import type { AbilityFeedback } from "../services/modes/ability";
import type { ChampionFeedback } from "../services/modes/champion";
import type { ItemFeedback } from "../services/modes/item";
import type { OldItemFeedback } from "../services/modes/oldItem";
import type { SplashFeedback } from "../services/modes/splash";
import type { TargetAnswer } from "../services/modes/types";
import type { z } from "zod";
import type * as payloads from "../schemas/versus";

export const VERSUS_MODES = [
  "champion",
  "splash",
  "ability",
  "item",
  "oldItem",
] as const;

export const MAX_PLAYERS = 10;

export type VersusMode = (typeof VERSUS_MODES)[number];
export type VersusScoring = "first" | "speed";
export type VersusBlur = "smooth" | "blocky";

export type VersusPhase =
  "lobby" | "preparing_round" | "in_round" | "round_end" | "game_end";

export type VersusEndReason =
  "completed" | "not_enough_players" | "content_unavailable";

export type VersusSettings = {
  maxPlayers: number;
  rounds: number;
  modes: VersusMode[];
  // null turns the limit off.
  timeLimitSec: 30 | 60 | 90 | 120 | 180 | null;
  scoring: VersusScoring;
  // Picture modes: the picture loses its colour / is turned upside down.
  monochrome: boolean;
  flipped: boolean;
  // Champion mode: the resource column only says Mana or Manaless.
  simpleResource: boolean;
  blur: VersusBlur;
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

export type VersusStanding = {
  playerId: number;
  nickname: string;
  score: number;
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

export type VersusSettingChange = {
  [Setting in keyof VersusSettings]: {
    setting: Setting;
    before: VersusSettings[Setting];
    after: VersusSettings[Setting];
  };
}[keyof VersusSettings];

export type VersusChatEntry = { id: number; at: number } & (
  | { kind: "message"; playerId: number; nickname: string; text: string }
  | {
      kind: "system";
      event: VersusSystemEvent;
      nickname: string | null;
      round: number | null;
      // Only on settings_changed.
      change?: VersusSettingChange;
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
    // Opens the sealed first stage of the round's picture, from startsAt on.
    asset: { id: string; key: string } | null;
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
    points: number | null;
  };
  nextRoundAt: number | null;
  // Filled between rounds and after the game.
  history: VersusRoundSummary[];
  // Best first, as the game ended. Empty until then.
  finalStandings: VersusStanding[];
  endReason: VersusEndReason | null;
  chat: VersusChatEntry[];
  // Authors of messages hidden until this player solves the round.
  hiddenChatters: string[];
};

// Sent before the round starts, so the picture can't be seen until the key
// arrives in room:state.
export type VersusRoundAsset = {
  roundId: string;
  mode: VersusMode;
  asset:
    | { kind: "none" }
    | {
        kind: "sealed";
        id: string;
        stages: number;
        // Blur of the sealed stage, as a share of the picture's width.
        maxBlur: number;
        // AES-256-GCM; `data` is the ciphertext followed by the tag, base64.
        iv: string;
        data: string;
      };
};

// A sharper stage of the picture, sent only once it is due.
export type VersusRoundStage = {
  roundId: string;
  assetId: string;
  stage: number;
  // Gaussian sigma already in the picture, as a share of its width.
  blur: number;
  // WebP, base64.
  image: string;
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

/**
 * What `room:state` carries. The pieces that only ever change on their own are
 * left out when this client already holds them, and the client keeps the ones it
 * has: the player's own guesses, the chat with `hiddenChatters`, and `history`.
 * A client sent the room for the first time, or again after joining, gets all of
 * it.
 */
export type VersusRoomUpdate = Omit<
  VersusRoomView,
  "me" | "history" | "chat" | "hiddenChatters"
> & {
  me: Omit<VersusRoomView["me"], "guesses"> &
    Partial<Pick<VersusRoomView["me"], "guesses">>;
} & Partial<Pick<VersusRoomView, "history" | "chat" | "hiddenChatters">>;

export type ServerToClientEvents = {
  "room:state": (update: VersusRoomUpdate) => void;
  "round:asset": (payload: VersusRoundAsset) => void;
  "round:stage": (payload: VersusRoundStage) => void;
  "room:removed": (payload: { reason: "kicked" | "closed" }) => void;
  "session:replaced": () => void;
};

type NoData = object;
type Request<Schema extends z.ZodType, Data = NoData> = {
  body: z.input<Schema>;
  data: Data;
};

export type VersusRequests = {
  "room:create": Request<typeof payloads.noBody, { roomCode: string }>;
  // Also how a player gets back in after a disconnect or a refresh.
  "room:join": Request<typeof payloads.roomCodeBody, { roomCode: string }>;
  "room:leave": Request<typeof payloads.noBody>;
  "room:kick": Request<typeof payloads.kickBody>;
  "room:settings": Request<typeof payloads.settingsBody>;
  "room:ready": Request<typeof payloads.readyBody>;
  "game:start": Request<typeof payloads.startBody>;
  "game:resume": Request<typeof payloads.noBody>;
  "game:lobby": Request<typeof payloads.noBody>;
  "round:ready": Request<typeof payloads.roundReadyBody>;
  "guess:submit": Request<
    typeof payloads.versusGuessBody,
    { correct: boolean }
  >;
  "chat:send": Request<typeof payloads.chatBody>;
};

export type ClientToServerEvents = {
  [E in keyof VersusRequests]: (
    payload: VersusRequests[E]["body"],
    ack: (reply: VersusAck<VersusRequests[E]["data"]>) => void,
  ) => void;
};

// Only the inferred types are used. Keep in step with backend/types/versus.ts and backend/schemas/versus.ts.
import { z } from "zod";
import { championComparisonResult } from "./responses";

export const versusMode = z.enum([
  "champion",
  "splash",
  "ability",
  "item",
  "oldItem",
]);
export const versusScoring = z.enum(["first", "speed"]);
export const versusBlur = z.enum(["smooth", "blocky"]);
export const versusPhase = z.enum([
  "lobby",
  "preparing_round",
  "in_round",
  "round_end",
  "game_end",
]);
export const versusEndReason = z.enum([
  "completed",
  "not_enough_players",
  "content_unavailable",
]);

export const versusSettings = z.object({
  maxPlayers: z.number(),
  rounds: z.number(),
  modes: z.array(versusMode),
  timeLimitSec: z.union([
    z.literal(30),
    z.literal(60),
    z.literal(90),
    z.literal(120),
    z.literal(180),
    z.null(),
  ]),
  scoring: versusScoring,
  monochrome: z.boolean(),
  flipped: z.boolean(),
  simpleResource: z.boolean(),
  blur: versusBlur,
});

export const versusFeedback = z.union([
  z.object({
    properties: championComparisonResult,
    title: z.string().nullable().optional(),
  }),
  // Splash and ability.
  z.object({
    championKey: z.string().nullable(),
    name: z.string().nullable().optional(),
    title: z.string().nullable().optional(),
    abilityName: z.string().nullable().optional(),
  }),
  // Item ids are numbers, legacy item ids are keys.
  z.object({ itemId: z.number(), name: z.string() }),
  z.object({ itemId: z.string().nullable(), name: z.string() }),
]);

export const versusGuess = z.object({
  guess: z.string(),
  correct: z.boolean(),
  feedback: versusFeedback,
});

export const versusAnswer = z.object({
  name: z.string(),
  key: z.string(),
  title: z.string().nullable(),
  image: z.string().optional(),
});

export const versusRoundResult = z.object({
  playerId: z.number(),
  nickname: z.string(),
  solved: z.boolean(),
  elapsedMs: z.number().nullable(),
  points: z.number(),
  tries: z.number(),
  total: z.number(),
});

export const versusRoundSummary = z.object({
  number: z.number(),
  mode: versusMode,
  answer: versusAnswer,
  results: z.array(versusRoundResult),
});

export const versusSystemEvent = z.enum([
  "joined",
  "left",
  "kicked",
  "host_changed",
  "settings_changed",
  "round_started",
  "solved",
  "time_up",
  "disconnected",
  "reconnected",
]);

const change = <Name extends string, Value extends z.ZodType>(
  setting: Name,
  value: Value,
) => z.object({ setting: z.literal(setting), before: value, after: value });

export const versusSettingChange = z.discriminatedUnion("setting", [
  change("maxPlayers", versusSettings.shape.maxPlayers),
  change("rounds", versusSettings.shape.rounds),
  change("modes", versusSettings.shape.modes),
  change("timeLimitSec", versusSettings.shape.timeLimitSec),
  change("scoring", versusSettings.shape.scoring),
  change("monochrome", versusSettings.shape.monochrome),
  change("flipped", versusSettings.shape.flipped),
  change("simpleResource", versusSettings.shape.simpleResource),
  change("blur", versusSettings.shape.blur),
]);

export const versusChatEntry = z.discriminatedUnion("kind", [
  z.object({
    id: z.number(),
    at: z.number(),
    kind: z.literal("message"),
    playerId: z.number(),
    nickname: z.string(),
    text: z.string(),
  }),
  z.object({
    id: z.number(),
    at: z.number(),
    kind: z.literal("system"),
    event: versusSystemEvent,
    nickname: z.string().nullable(),
    round: z.number().nullable(),
    // Only on settings_changed.
    change: versusSettingChange.optional(),
  }),
]);

export const versusPlayer = z.object({
  id: z.number(),
  nickname: z.string(),
  score: z.number(),
  isHost: z.boolean(),
  ready: z.boolean(),
  status: z.enum(["connected", "disconnected", "away"]),
  tries: z.number(),
  solvedInMs: z.number().nullable(),
});

export const versusStanding = z.object({
  playerId: z.number(),
  nickname: z.string(),
  score: z.number(),
});

export const versusRoom = z.object({
  code: z.string(),
  version: z.number(),
  serverNow: z.number(),
  phase: versusPhase,
  settings: versusSettings,
  players: z.array(versusPlayer),
  round: z
    .object({
      id: z.string(),
      number: z.number(),
      total: z.number(),
      mode: versusMode,
      startsAt: z.number().nullable(),
      endsAt: z.number().nullable(),
      // Opens the sealed first stage of the picture, from startsAt on.
      asset: z.object({ id: z.string(), key: z.string() }).nullable(),
    })
    .nullable(),
  pause: z
    .object({
      since: z.number(),
      resumesAt: z.number(),
      waitingFor: z.array(
        z.object({
          playerId: z.number(),
          nickname: z.string(),
          until: z.number(),
        }),
      ),
    })
    .nullable(),
  me: z.object({
    id: z.number(),
    guesses: z.array(versusGuess),
    answer: versusAnswer.nullable(),
    points: z.number().nullable(),
  }),
  nextRoundAt: z.number().nullable(),
  history: z.array(versusRoundSummary),
  finalStandings: z.array(versusStanding),
  endReason: versusEndReason.nullable(),
  chat: z.array(versusChatEntry),
  hiddenChatters: z.array(z.string()),
});

// What `room:state` carries. The server leaves out the player's own guesses, the
// chat with its hidden chatters, and the history while the client already holds
// them; the reducer keeps what it has.
export const versusRoomUpdate = versusRoom.extend({
  me: versusRoom.shape.me.partial({ guesses: true }),
  history: versusRoom.shape.history.optional(),
  chat: versusRoom.shape.chat.optional(),
  hiddenChatters: versusRoom.shape.hiddenChatters.optional(),
});

export const versusRoundAsset = z.object({
  roundId: z.string(),
  mode: versusMode,
  asset: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("none") }),
    z.object({
      kind: z.literal("sealed"),
      id: z.string(),
      stages: z.number(),
      // Blur of the sealed stage, as a share of the picture's width.
      maxBlur: z.number(),
      // AES-256-GCM; `data` is the ciphertext followed by the tag, base64.
      iv: z.string(),
      data: z.string(),
    }),
  ]),
});

// A sharper stage of the picture, sent only once it is due.
export const versusRoundStage = z.object({
  roundId: z.string(),
  assetId: z.string(),
  stage: z.number(),
  // Gaussian sigma already in the picture, as a share of its width.
  blur: z.number(),
  // WebP, base64.
  image: z.string(),
});

export const versusErrorCode = z.enum([
  "UNAUTHORIZED",
  "INVALID_PAYLOAD",
  "RATE_LIMITED",
  "ROOM_NOT_FOUND",
  "ROOM_FULL",
  "GAME_IN_PROGRESS",
  "SERVER_FULL",
  "NOT_IN_ROOM",
  "NOT_HOST",
  "INVALID_STATE",
  "PLAYER_NOT_FOUND",
  "TOO_MANY_PLAYERS",
  "NOT_ENOUGH_PLAYERS",
  "NOT_ALL_READY",
  "SPEED_NEEDS_TIME_LIMIT",
  "NOT_STARTED",
  "ROUND_OVER",
  "PAUSED",
  "ALREADY_SOLVED",
  "ALREADY_GUESSED",
  "UNKNOWN_GUESS",
  "INTERNAL",
]);

export const versusFailure = z.object({
  ok: z.literal(false),
  error: versusErrorCode,
  players: z.number().optional(),
  maxPlayers: z.number().optional(),
});

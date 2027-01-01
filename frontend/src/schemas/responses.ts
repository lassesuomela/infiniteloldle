// Only the inferred types are used, so zod stays out of the bundle and responses are not checked at runtime.
import { z } from "zod";

const success = <T extends z.ZodRawShape>(shape: T) =>
  z.object({ status: z.literal("success"), ...shape });

export const apiError = z.object({
  status: z.literal("error"),
  message: z.string(),
});

// /champions, /items and /oldItems still send the caught error itself instead of a message.
export const apiLegacyError = z.object({
  status: z.literal("error"),
  error: z.unknown(),
});

const match = z.union([z.boolean(), z.literal("partial")]);

export const championInfo = z.object({
  guessedChampion: z.string(),
  championKey: z.string(),
  resource: z.string(),
  gender: z.number(),
  position: z.string(),
  rangeType: z.string(),
  region: z.string(),
  releaseYear: z.string(),
  genre: z.string(),
  damageType: z.string(),
});

export const championComparison = z.object({
  sameResource: z.boolean(),
  sameGender: z.boolean(),
  sameReleaseYear: z.enum(["=", "<", ">"]),
  samePosition: match,
  sameRangeType: match,
  sameRegion: match,
  sameGenre: match,
  sameDamageType: match,
});

export const championComparisonResult = z.tuple([
  championInfo,
  championComparison,
]);

export const championListItem = z.object({
  value: z.string().nullable(),
  image: z.string().nullable(),
});

export const champions = z.union([
  success({ champions: z.array(championListItem) }),
  apiError,
  apiLegacyError,
]);

export const championGuess = z.union([
  success({
    correctGuess: z.boolean(),
    properties: championComparisonResult,
    guessCount: z.number(),
    title: z.string().nullable().optional(),
  }),
  apiError,
]);

export const items = z.union([
  success({ items: z.array(z.object({ value: z.string() })) }),
  apiLegacyError,
]);

export const imageSprite = z.union([success({ result: z.string() }), apiError]);

export const itemGuess = z.union([
  success({
    correctGuess: z.boolean(),
    itemId: z.number(),
    name: z.string(),
    guessCount: z.number(),
  }),
  apiError,
]);

export const oldItemGuess = z.union([
  success({
    correctGuess: z.boolean(),
    itemId: z.string().nullable(),
    name: z.string(),
    guessCount: z.number(),
  }),
  apiError,
]);

export const splashGuess = z.union([
  success({
    correctGuess: z.boolean(),
    championKey: z.string().nullable(),
    name: z.string().nullable().optional(),
    title: z.string().nullable().optional(),
    guessCount: z.number(),
  }),
  apiError,
]);

export const abilityGuess = z.union([
  success({
    correctGuess: z.boolean(),
    championKey: z.string().nullable(),
    name: z.string().nullable(),
    abilityName: z.string().optional(),
    guessCount: z.number(),
  }),
  apiError,
]);

export const clueConfig = z.union([
  success({
    config: z.object({
      clue: z.object({
        champion: z.object({
          abilityClueThreshold: z.number(),
          splashClueThreshold: z.number(),
        }),
        ability: z.object({ splashClueThreshold: z.number() }),
        splash: z.object({ abilityClueThreshold: z.number() }),
      }),
    }),
  }),
  apiError,
]);

export const clue = z.union([
  success({
    clue: z
      .object({ type: z.enum(["splash_art", "ability"]), data: z.string() })
      .nullable(),
    message: z.string().optional(),
  }),
  apiError,
]);

export const message = z.union([success({ message: z.string() }), apiError]);

export const createUser = z.union([success({ token: z.string() }), apiError]);

export const player = z.object({
  nickname: z.string(),
  prestige: z.number(),
  score: z.number(),
  country: z.string().nullable(),
  timestamp: z.string(),
  user_rank: z.union([z.number(), z.literal("n/a")]).optional(),
});

export const checkUser = z.union([
  success({
    message: z.string(),
    player: player.required({ user_rank: true }).extend({
      newPlayerHelp: z
        .object({
          clues: z.object({
            abilityClueThreshold: z.number(),
            splashClueThreshold: z.number(),
          }),
        })
        .nullable(),
    }),
  }),
  apiError,
]);

export const scoreboard = z.union([
  success({
    scores: z.array(player),
    registered_count: z.number(),
    player_count: z.number(),
  }),
  z.object({
    status: z.literal("error"),
    error: z.string(),
    scores: z.array(player),
  }),
]);

export const championResult = z.object({
  key: z.string(),
  isCorrect: z.boolean(),
  name: z.string(),
});

export const itemResult = z.object({
  itemId: z.number(),
  name: z.string(),
  isCorrect: z.boolean(),
});

export const oldItemResult = z.object({
  id: z.string(),
  name: z.string(),
  isCorrect: z.boolean(),
});

const versusGauges = {
  connections: z.number(),
  players: z.number(),
  rooms: z.number(),
  playing: z.number(),
};

const versusPeak = z.object({ value: z.number(), at: z.string().nullable() });

export const versusStats = success({
  live: z.object({
    ...versusGauges,
    lobbies: z.number(),
    finished: z.number(),
  }),
  limits: z.object({ rooms: z.number(), connections: z.number() }),
  peaks: z.object({
    connections: versusPeak,
    players: versusPeak,
    rooms: versusPeak,
    playing: versusPeak,
  }),
  hourly: z.array(
    z.object({
      hour: z.string(),
      ...versusGauges,
      roomsCreated: z.number(),
      gamesStarted: z.number(),
      refused: z.number(),
    }),
  ),
});

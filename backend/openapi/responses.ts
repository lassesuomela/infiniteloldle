import { z } from "zod";

// These describe the API for the docs only; nothing validates responses at runtime.
// They're strict so tests/openapiContract.test.ts fails when a handler adds or drops a field.
const success = <T extends z.ZodRawShape>(shape: T) =>
  z.strictObject({ status: z.literal("success"), ...shape });

export const error = z.strictObject({
  status: z.literal("error"),
  message: z.string(),
});

export const rateLimited = z
  .string()
  .meta({ description: "Plain text, not JSON" });

export const created = success({
  token: z.string().meta({ description: "Bearer token for the new player" }),
});

export const message = success({ message: z.string() });

export const player = success({
  message: z.string(),
  player: z.strictObject({
    nickname: z.string(),
    timestamp: z.string().meta({ description: "Sign-up date, M/D/YYYY" }),
    prestige: z.int(),
    score: z.int(),
    country: z.string().nullable(),
    user_rank: z
      .union([z.int(), z.literal("n/a")])
      .meta({ description: '"n/a" until the player has a score' }),
    newPlayerHelp: z
      .strictObject({
        clues: z.strictObject({
          abilityClueThreshold: z.int(),
          splashClueThreshold: z.int(),
        }),
      })
      .nullable()
      .meta({
        description:
          "Extra help in champion mode, with the player's own clue thresholds. Null for everyone but the tested half of the new players",
      }),
  }),
});

export const scoreboard = success({
  scores: z.array(
    z.strictObject({
      nickname: z.string(),
      timestamp: z.string(),
      score: z.int(),
      prestige: z.int(),
      country: z.string().nullable(),
    }),
  ),
  registered_count: z.int(),
  player_count: z.int(),
});

export const champions = success({
  champions: z.array(
    z.strictObject({
      value: z.string().nullable().meta({ description: "Champion name" }),
      image: z.string().nullable().meta({ description: "Champion key" }),
    }),
  ),
});

export const items = success({
  items: z.array(z.strictObject({ value: z.string() })),
});

const threshold = z.int().meta({ description: "Guesses needed to unlock" });

export const config = success({
  config: z.strictObject({
    clue: z.strictObject({
      champion: z.strictObject({
        abilityClueThreshold: threshold,
        splashClueThreshold: threshold,
      }),
      ability: z.strictObject({ splashClueThreshold: threshold }),
      splash: z.strictObject({ abilityClueThreshold: threshold }),
    }),
  }),
});

const nicknameScores = z.array(
  z.strictObject({ nickname: z.string(), score: z.int() }),
);

export const stats = success({
  stats: z.array(
    z.strictObject({
      id: z.int(),
      date: z.string(),
      dau: z.int(),
      requests: z.int(),
    }),
  ),
  register_count: z.int(),
  player_count: z.int(),
  item_count: z.int(),
  champion_count: z.int(),
  global_skin_count: z.int(),
  old_item_count: z.int(),
  player_stats: nicknameScores,
  todays_players: nicknameScores,
  todays_player_count: z.int(),
  yesterdays_player_count: z.int(),
  top_countries: z.array(
    z.strictObject({ Country: z.string(), Players: z.int() }),
  ),
  user_data: z.array(
    z.strictObject({ users: z.int(), players: z.int(), date: z.string() }),
  ),
  dau: z.int(),
  mau: z.int(),
  score_count_graph: z.array(
    z.strictObject({ score_range: z.string(), Players: z.int() }),
  ),
});

const versusGauges = {
  connections: z.int(),
  players: z.int(),
  rooms: z.int(),
  playing: z.int(),
};

const versusPeak = z.strictObject({
  value: z.int(),
  at: z.string().nullable(),
});

export const versusStats = success({
  live: z.strictObject({
    ...versusGauges,
    lobbies: z.int(),
    finished: z.int(),
  }),
  limits: z.strictObject({ rooms: z.int(), connections: z.int() }),
  peaks: z.strictObject({
    connections: versusPeak,
    players: versusPeak,
    rooms: versusPeak,
    playing: versusPeak,
  }),
  hourly: z.array(
    z.strictObject({
      hour: z.string(),
      ...versusGauges,
      roomsCreated: z.int(),
      gamesStarted: z.int(),
      refused: z.int(),
    }),
  ),
});

const match = z
  .union([z.boolean(), z.literal("partial")])
  .meta({ description: 'true, false or "partial"' });

const trait = z.string().nullable();

export const championGuess = success({
  correctGuess: z.boolean(),
  properties: z
    .tuple([
      z.strictObject({
        guessedChampion: trait,
        championKey: trait,
        resource: trait,
        gender: z.int().nullable(),
        position: trait,
        rangeType: trait,
        region: trait,
        releaseYear: trait,
        genre: trait,
        damageType: trait,
      }),
      z.strictObject({
        sameResource: z.boolean(),
        sameGender: z.boolean(),
        sameReleaseYear: z.enum(["=", ">", "<"]).meta({
          description: '">" means the answer was released later',
        }),
        samePosition: match,
        sameRangeType: match,
        sameRegion: match,
        sameGenre: match,
        sameDamageType: match,
      }),
    ])
    .meta({
      description:
        "Two items: the guessed champion's traits, then how they compare with the answer",
    }),
  guessCount: z.int(),
  title: trait.optional().meta({ description: "Only when correct" }),
});

export const splashGuess = success({
  correctGuess: z.boolean(),
  championKey: trait,
  name: trait.optional().meta({ description: "Only when wrong" }),
  title: trait.optional().meta({ description: "Only when correct" }),
  guessCount: z.int(),
});

export const abilityGuess = success({
  correctGuess: z.boolean(),
  championKey: trait,
  name: trait,
  abilityName: z.string().optional().meta({ description: "Only when correct" }),
  guessCount: z.int(),
});

export const itemGuess = success({
  correctGuess: z.boolean(),
  itemId: z.int().meta({ description: "Riot item id" }),
  name: z.string(),
  guessCount: z.int(),
});

export const oldItemGuess = success({
  correctGuess: z.boolean(),
  itemId: z.string().nullable().meta({ description: "Old item key" }),
  name: z.string(),
  guessCount: z.int(),
});

export const image = success({
  result: z.string().meta({ description: "Base64-encoded WebP image" }),
});

export const clue = z.union([
  success({ clue: z.null(), message: z.string() }),
  success({
    clue: z.strictObject({
      type: z.enum(["splash_art", "ability"]),
      data: z.string().meta({ description: "Base64-encoded WebP image" }),
    }),
  }),
]);

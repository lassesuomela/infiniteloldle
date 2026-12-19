import { z } from "zod";
import clueConfig from "../configs/clues";
import { guessBodySchema } from "../schemas/guess";
import {
  changeNicknameBodySchema,
  createUserBodySchema,
} from "../schemas/nickname";
import * as schemas from "./responses";

export type Method = "get" | "post" | "put" | "delete";

type ResponseDoc = {
  description: string;
  schema: z.ZodType;
  examples: Record<string, unknown>;
};

export type Endpoint = {
  method: Method;
  path: string;
  tag: string;
  summary: string;
  description: string;
  auth: boolean;
  countryHeader: boolean;
  body?: { schema: z.ZodType; example: object; required: boolean };
  responses: Record<string, ResponseDoc>;
};

type Outcome = { schema: z.ZodType; examples: Record<string, unknown> };

type Definition = {
  method: Method;
  path: string;
  tag: string;
  summary: string;
  description: string;
  // "user": behind the token middleware and authUser. "token": the middleware only.
  auth?: "user" | "token";
  countryHeader?: boolean;
  body?: Endpoint["body"] & { errors: Record<string, string> };
  ok: Outcome;
  // Further bodies the handler sends with 200, mostly `status: "error"`.
  alsoOk?: Outcome[];
  errors?: Record<string, ResponseDoc>;
};

const failure = (message: string) => ({ status: "error", message });

const failures = (messages: Record<string, string>): Outcome => ({
  schema: schemas.error,
  examples: Object.fromEntries(
    Object.entries(messages).map(([name, message]) => [name, failure(message)]),
  ),
});

const errorResponse = (
  description: string,
  messages: Record<string, string>,
): ResponseDoc => ({ description, ...failures(messages) });

const notFound = (message: string) => ({
  "404": errorResponse("Image file is missing on the server", {
    missingImage: message,
  }),
});

const headerErrors = failures({
  missingHeader: "No authorization header found",
  malformedHeader: "Malformed authorization header",
  shortToken: "Token is required",
});

function merge(outcomes: Outcome[]): Outcome {
  const [first, ...rest] = [...new Set(outcomes.map((o) => o.schema))];
  if (!first) throw new Error("A response needs a schema");
  return {
    schema: rest.length ? z.union([first, ...rest]) : first,
    examples: Object.assign({}, ...outcomes.map((o) => o.examples)),
  };
}

function define({
  auth,
  countryHeader = false,
  body,
  ok,
  alsoOk = [],
  errors = {},
  ...rest
}: Definition): Endpoint {
  const outcomes = [ok, ...alsoOk, ...(auth ? [headerErrors] : [])];
  const responses: Endpoint["responses"] = {
    "200": {
      description: auth
        ? 'Success, or `status: "error"`. A missing or malformed Authorization header is also answered with 200.'
        : "Success",
      ...merge(outcomes),
    },
    ...(body && {
      "400": errorResponse("The request body is invalid", body.errors),
    }),
    ...(auth === "user" && {
      "401": errorResponse("No player has this token", {
        unknownToken: "Token is invalid",
      }),
    }),
    "429": {
      description: "Over 900 requests in 15 minutes from one address",
      schema: schemas.rateLimited,
      examples: {
        rateLimited: "Too many requests, please try again later.",
      },
    },
    "500": errorResponse("Unexpected server error", {
      serverError: "Internal server error",
    }),
    ...errors,
  };

  return {
    ...rest,
    auth: auth !== undefined,
    countryHeader,
    ...(body && {
      body: {
        schema: body.schema,
        example: body.example,
        required: body.required,
      },
    }),
    responses,
  };
}

const guessBody = (guess: string) => ({
  schema: guessBodySchema,
  example: { guess },
  required: true,
  errors: {
    missingGuess: "Guess is required",
    notAString: "Guess must be a string",
    tooLong: "Guess is too long",
    notAnObject: "Request body must be a JSON object",
  },
});

const newToken =
  "q0m3Zr9V5yKf2b1xJtQwE8uHc4nLp7aSdGhY6iOeRzTXvBNm0lCkPjUfWsDgAoI1";
const image = "UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=";

const champion = {
  notFound: "Nothing found with that champion name",
};

const imageResponse: Outcome = {
  schema: schemas.image,
  examples: { image: { status: "success", result: image } },
};

const lockedClue = {
  status: "success",
  clue: null,
  message: "Not enough guesses to unlock clue",
};

const clue = (type: "splash_art" | "ability"): Outcome => ({
  schema: schemas.clue,
  examples: {
    unlocked: { status: "success", clue: { type, data: image } },
    locked: lockedClue,
  },
});

const reroll = (
  path: string,
  mode: string,
  success: string,
  extraErrors: Record<string, string> = {},
): Endpoint =>
  define({
    method: "put",
    path,
    tag: "Player",
    summary: `Give up the current ${mode} round`,
    description: `Picks a new unsolved ${mode} target, marks the old round as given up and resets the guess count.`,
    auth: "user",
    ok: {
      schema: schemas.message,
      examples: { rerolled: { status: "success", message: success } },
    },
    alsoOk: [
      failures({ failed: "Error on updating user data", ...extraErrors }),
    ],
  });

export const endpoints: Endpoint[] = [
  define({
    method: "post",
    path: "/user",
    tag: "Player",
    summary: "Create a player",
    description:
      "Creates a player with random targets in every game mode and returns their token. The body is optional; without a nickname a random `Teemo#XXXXX` is used. Nicknames are trimmed and cut to 30 characters.",
    countryHeader: true,
    body: {
      schema: createUserBodySchema,
      example: { nickname: "Faker" },
      required: false,
      errors: {
        notAString: "Nickname must be a string",
        notAnObject: "Request body must be a JSON object",
      },
    },
    ok: {
      schema: schemas.created,
      examples: { created: { status: "success", token: newToken } },
    },
    alsoOk: [
      failures({
        noChampions: "Error on fetching champion ids",
        noSkins: "No skins found for this champion",
      }),
    ],
    errors: {
      "500": errorResponse("Unexpected server error", {
        createFailed: "Error on creating user",
        serverError: "Internal server error",
      }),
    },
  }),
  define({
    method: "get",
    path: "/user",
    tag: "Player",
    summary: "Get the current player",
    description:
      "Profile, score and rank of the token's player. Cached for 30 seconds. An unknown token is answered with 500, not 401.",
    auth: "token",
    ok: {
      schema: schemas.player,
      examples: {
        player: {
          status: "success",
          message: "Token is valid",
          player: {
            nickname: "Faker",
            timestamp: "12/19/2026",
            prestige: 0,
            score: 12,
            country: "FI",
            user_rank: 42,
          },
        },
      },
    },
    errors: {
      "500": errorResponse("Unknown token, or the database is unreachable", {
        unknownToken: "Error on fetching user",
      }),
    },
  }),
  define({
    method: "delete",
    path: "/user",
    tag: "Player",
    summary: "Delete the current player",
    description: "Permanently deletes the token's player.",
    auth: "token",
    ok: {
      schema: schemas.message,
      examples: {
        deleted: { status: "success", message: "Account deleted" },
      },
    },
    alsoOk: [
      failures({
        unknownToken: "No user was found with that token",
        failed: "Error on deleting account",
      }),
    ],
  }),
  define({
    method: "put",
    path: "/user/nickname",
    tag: "Player",
    summary: "Change nickname",
    description: "The nickname is trimmed and cut to 30 characters.",
    auth: "token",
    body: {
      schema: changeNicknameBodySchema,
      example: { nickname: "Hide on bush" },
      required: true,
      errors: {
        missing: "Nickname is required",
        notAString: "Nickname must be a string",
        notAnObject: "Request body must be a JSON object",
      },
    },
    ok: {
      schema: schemas.message,
      examples: {
        updated: { status: "success", message: "Nickname updated" },
      },
    },
    alsoOk: [
      failures({
        unknownToken: "No user was found with that token",
        failed: "Error on changing nickname",
      }),
    ],
  }),
  define({
    method: "put",
    path: "/user/country",
    tag: "Player",
    summary: "Update country",
    description:
      "Stores the country from the `cf-ipcountry` header, which Cloudflare sets in production.",
    auth: "token",
    countryHeader: true,
    ok: {
      schema: schemas.message,
      examples: {
        updated: { status: "success", message: "Country updated" },
      },
    },
    alsoOk: [
      failures({
        unknownToken: "No user was found with that token",
        failed: "Error on setting country",
      }),
    ],
  }),
  reroll("/user/champion", "champion", "Changed guess to champion game"),
  reroll("/user/splash", "splash art", "Changed splash guess", {
    noSkins: "No skins found for this champion",
  }),
  reroll("/user/item", "item", "Changed item guess"),
  reroll("/user/oldItem", "old item", "Changed old item guess"),
  reroll("/user/ability", "ability", "Changed ability guess"),
  define({
    method: "get",
    path: "/champions",
    tag: "Game data",
    summary: "List champions",
    description: "Every champion name and key. Cached for 24 hours.",
    ok: {
      schema: schemas.champions,
      examples: {
        champions: {
          status: "success",
          champions: [
            { value: "Aatrox", image: "Aatrox" },
            { value: "Ahri", image: "Ahri" },
          ],
        },
      },
    },
    alsoOk: [
      {
        schema: schemas.listError,
        examples: {
          databaseError: { status: "error", error: { code: "ECONNREFUSED" } },
        },
      },
    ],
  }),
  ...(["/items", "/oldItems"] as const).map((path) =>
    define({
      method: "get",
      path,
      tag: "Game data",
      summary: path === "/items" ? "List items" : "List old items",
      description:
        path === "/items"
          ? "Names of the current items. Cached for 24 hours."
          : "Names of the removed items. Cached for 6 hours.",
      ok: {
        schema: schemas.items,
        examples: {
          items: {
            status: "success",
            items:
              path === "/items"
                ? [{ value: "Boots" }, { value: "Faerie Charm" }]
                : [{ value: "Abyssal Scepter" }, { value: "Adaptive Helm" }],
          },
        },
      },
      alsoOk: [
        {
          schema: schemas.listError,
          examples: {
            databaseError: {
              status: "error",
              error: { code: "ECONNREFUSED" },
            },
          },
        },
      ],
    }),
  ),
  define({
    method: "get",
    path: "/config",
    tag: "Game data",
    summary: "Get clue thresholds",
    description: "How many guesses unlock each clue.",
    ok: {
      schema: schemas.config,
      examples: {
        config: { status: "success", config: { clue: clueConfig } },
      },
    },
  }),
  define({
    method: "get",
    path: "/scoreboard",
    tag: "Statistics",
    summary: "Top 10 players",
    description:
      "The ten highest scores and player counts. Cached for 30 seconds.",
    ok: {
      schema: schemas.scoreboard,
      examples: {
        scoreboard: {
          status: "success",
          scores: [
            {
              nickname: "Faker",
              timestamp: "3/8/2025",
              score: 312,
              prestige: 1,
              country: "KR",
            },
          ],
          registered_count: 5120,
          player_count: 3410,
        },
      },
    },
    alsoOk: [
      {
        schema: schemas.scoreboardEmpty,
        examples: {
          noResults: {
            status: "error",
            error: "No results found",
            scores: [],
          },
        },
      },
    ],
  }),
  define({
    method: "get",
    path: "/stats",
    tag: "Statistics",
    summary: "Site statistics",
    description:
      "Player counts, leaderboards and history. Cached for 30 seconds.",
    ok: {
      schema: schemas.stats,
      examples: {
        stats: {
          status: "success",
          stats: [
            {
              id: 2,
              date: "2026-12-18T23:55:00.000Z",
              dau: 140,
              requests: 5300,
            },
          ],
          register_count: 5120,
          player_count: 3410,
          item_count: 200,
          champion_count: 171,
          global_skin_count: 1900,
          old_item_count: 250,
          player_stats: [{ nickname: "Faker", score: 312 }],
          todays_players: [{ nickname: "Hide on bush", score: 3 }],
          todays_player_count: 25,
          yesterdays_player_count: 31,
          top_countries: [{ Country: "FI", Players: 900 }],
          user_data: [
            { users: 12, players: 8, date: "2026-12-18T23:55:00.000Z" },
          ],
          dau: 140,
          mau: 4100,
          score_count_graph: [{ score_range: "1-5", Players: 1200 }],
        },
      },
    },
    errors: {
      "500": {
        description: "Statistics could not be read",
        schema: z.union([schemas.statsError, schemas.error]),
        examples: {
          noData: { status: "error", error: "No statistics data found" },
          processing: {
            status: "error",
            error: "Error processing statistics data",
          },
          serverError: failure("Internal server error"),
        },
      },
    },
  }),
  define({
    method: "post",
    path: "/guess",
    tag: "Champion game",
    summary: "Guess the champion",
    description:
      "Compares the guess with the player's current champion. A correct guess raises the score and picks a new champion.",
    auth: "user",
    body: guessBody("Ahri"),
    ok: {
      schema: schemas.championGuess,
      examples: {
        wrong: {
          status: "success",
          correctGuess: false,
          properties: [
            {
              guessedChampion: "Ahri",
              championKey: "Ahri",
              resource: "Mana",
              gender: 2,
              position: "Middle",
              rangeType: "Ranged",
              region: "Ionia",
              releaseYear: "2011",
              genre: "Mage,Assassin",
              damageType: "Magic",
            },
            {
              sameResource: false,
              sameGender: false,
              sameReleaseYear: ">",
              samePosition: "partial",
              sameRangeType: false,
              sameRegion: false,
              sameGenre: false,
              sameDamageType: false,
            },
          ],
          guessCount: 1,
        },
        correct: {
          status: "success",
          correctGuess: true,
          properties: [
            {
              guessedChampion: "Aatrox",
              championKey: "Aatrox",
              resource: "Blood Well",
              gender: 1,
              position: "Top,Middle",
              rangeType: "Melee",
              region: "Runeterra",
              releaseYear: "2013",
              genre: "Fighter,Tank",
              damageType: "Physical",
            },
            {
              sameResource: true,
              sameGender: true,
              sameReleaseYear: "=",
              samePosition: true,
              sameRangeType: true,
              sameRegion: true,
              sameGenre: true,
              sameDamageType: true,
            },
          ],
          title: "the Darkin Blade",
          guessCount: 2,
        },
      },
    },
    alsoOk: [
      failures({
        unknownName: champion.notFound,
        noTarget: "Token is invalid",
      }),
    ],
  }),
  define({
    method: "get",
    path: "/clue/champion/splash",
    tag: "Champion game",
    summary: "Splash art clue",
    description: `A crop of the current champion's splash art, unlocked after ${clueConfig.champion.splashClueThreshold} guesses.`,
    auth: "user",
    ok: clue("splash_art"),
    alsoOk: [
      failures({
        noChampion: "Champion not found",
        noSkins: "No skins found for this champion",
      }),
    ],
    errors: notFound("Splash art not found"),
  }),
  define({
    method: "get",
    path: "/clue/champion/ability",
    tag: "Champion game",
    summary: "Ability icon clue",
    description: `One of the current champion's ability icons, unlocked after ${clueConfig.champion.abilityClueThreshold} guesses.`,
    auth: "user",
    ok: clue("ability"),
    alsoOk: [
      failures({
        noChampion: "Champion not found",
        noAbilities: "No abilities found for this champion",
      }),
    ],
    errors: notFound("Ability image not found"),
  }),
  define({
    method: "get",
    path: "/splash",
    tag: "Splash game",
    summary: "Get the current splash art",
    description: "The splash art the player has to identify.",
    auth: "user",
    ok: imageResponse,
    alsoOk: [
      failures({
        noTarget: "No current splash art set for this user",
        noSkin: "Splash art not found for this user",
      }),
    ],
  }),
  define({
    method: "post",
    path: "/splash",
    tag: "Splash game",
    summary: "Guess the champion on the splash art",
    description: "A correct guess raises the score and picks a new splash art.",
    auth: "user",
    body: guessBody("Aatrox"),
    ok: {
      schema: schemas.splashGuess,
      examples: {
        wrong: {
          status: "success",
          correctGuess: false,
          championKey: "Ahri",
          name: "Ahri",
          guessCount: 1,
        },
        correct: {
          status: "success",
          correctGuess: true,
          championKey: "Aatrox",
          title: "the Darkin Blade",
          guessCount: 2,
        },
      },
    },
    alsoOk: [
      failures({
        unknownName: champion.notFound,
        noTarget: "Token is invalid",
        noSkins: "No skins found for this champion",
      }),
    ],
  }),
  define({
    method: "get",
    path: "/clue/splash/ability",
    tag: "Splash game",
    summary: "Ability icon clue",
    description: `An ability icon of the champion on the splash art, unlocked after ${clueConfig.splash.abilityClueThreshold} guesses.`,
    auth: "user",
    ok: clue("ability"),
    alsoOk: [
      failures({
        noTarget: "No current splash art set for this user",
        noSkin: "Splash art not found for this user",
        noAbilities: "No abilities found for this champion",
      }),
    ],
    errors: notFound("Ability image not found"),
  }),
  define({
    method: "get",
    path: "/ability",
    tag: "Ability game",
    summary: "Get the current ability icon",
    description:
      "The ability icon the player has to identify. Picks one first if the player has none.",
    auth: "user",
    ok: imageResponse,
    alsoOk: [failures({ noAbility: "Ability not found for this user" })],
  }),
  define({
    method: "post",
    path: "/ability",
    tag: "Ability game",
    summary: "Guess the champion of the ability",
    description:
      "A correct guess raises the score and picks a new ability. The name is matched case-insensitively.",
    auth: "user",
    body: guessBody("Aatrox"),
    ok: {
      schema: schemas.abilityGuess,
      examples: {
        wrong: {
          status: "success",
          correctGuess: false,
          championKey: "Ahri",
          name: "Ahri",
          guessCount: 1,
        },
        correct: {
          status: "success",
          correctGuess: true,
          abilityName: "The Darkin Blade",
          name: "Aatrox",
          championKey: "Aatrox",
          guessCount: 2,
        },
      },
    },
    alsoOk: [
      failures({
        unknownName: champion.notFound,
        noTarget: "Token is invalid",
      }),
    ],
  }),
  define({
    method: "get",
    path: "/clue/ability/splash",
    tag: "Ability game",
    summary: "Splash art clue",
    description: `A crop of the champion's splash art, unlocked after ${clueConfig.ability.splashClueThreshold} guesses.`,
    auth: "user",
    ok: clue("splash_art"),
    alsoOk: [
      failures({
        noTarget: "No current ability set for this user",
        noAbility: "Ability not found for this user",
        noSkins: "No skins found for this champion",
      }),
    ],
    errors: notFound("Splash art not found"),
  }),
  define({
    method: "get",
    path: "/item",
    tag: "Item game",
    summary: "Get the current item id",
    description: "Riot id of the item the player has to name.",
    auth: "token",
    ok: {
      schema: schemas.itemSprite,
      examples: { item: { status: "success", result: 1001 } },
    },
    alsoOk: [
      failures({
        unknownToken: "Item was not found for that token",
        failed: "Error on fetching item",
      }),
    ],
  }),
  define({
    method: "post",
    path: "/item",
    tag: "Item game",
    summary: "Guess the item",
    description: "A correct guess raises the score and picks a new item.",
    auth: "user",
    body: guessBody("Boots"),
    ok: {
      schema: schemas.itemGuess,
      examples: {
        wrong: {
          status: "success",
          correctGuess: false,
          itemId: 1004,
          name: "Faerie Charm",
          guessCount: 1,
        },
        correct: {
          status: "success",
          correctGuess: true,
          itemId: 1001,
          name: "Boots",
          guessCount: 2,
        },
      },
    },
    alsoOk: [
      failures({
        unknownName: "No item with that name",
        noTarget: "Token is invalid",
      }),
    ],
  }),
  define({
    method: "get",
    path: "/oldItem",
    tag: "Old item game",
    summary: "Get the current old item image",
    description: "Image of the removed item the player has to name.",
    auth: "token",
    ok: imageResponse,
    alsoOk: [
      failures({
        unknownToken: "Item was not found for that token",
        failed: "Error on fetching item",
      }),
    ],
    errors: notFound("File not found"),
  }),
  define({
    method: "post",
    path: "/oldItem",
    tag: "Old item game",
    summary: "Guess the old item",
    description: "A correct guess raises the score and picks a new old item.",
    auth: "user",
    body: guessBody("Abyssal Scepter"),
    ok: {
      schema: schemas.oldItemGuess,
      examples: {
        wrong: {
          status: "success",
          correctGuess: false,
          itemId: "Adaptive_Helm",
          name: "Adaptive Helm",
          guessCount: 1,
        },
        correct: {
          status: "success",
          correctGuess: true,
          itemId: "Abyssal_Scepter",
          name: "Abyssal Scepter",
          guessCount: 2,
        },
      },
    },
    alsoOk: [
      failures({
        unknownName: "Nothing found with that item name",
        noTarget: "Token is invalid",
      }),
    ],
  }),
];

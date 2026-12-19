import type { ComponentProps } from "react";
import { describe, expectTypeOf, it } from "vitest";
import type ChampionDetails from "../components/games/components/champion/ChampionDetails";
import type {
  addToChampionGuessHistory,
  ChampionComparisonResult,
  ChampionInfo,
  ChampionComparison as HistoryChampionComparison,
} from "../components/games/history";
import type {
  AbilityGuessResponse,
  AbilitySpriteResponse,
  ApiErrorResponse,
  ApiSuccess,
  ChampionComparison,
  ChampionGuessResponse,
  ChampionsResponse,
  ScoreboardResponse,
  MessageResponse,
  GuessBody,
  CreateUserResponse,
  CheckUserResponse,
  ChangeNicknameBody,
  ClueConfigResponse,
  ClueResponse,
  ItemGuessResponse,
  ItemSpriteResponse,
  ItemsResponse,
  OldItemGuessResponse,
  OldItemSpriteResponse,
  OldItemsResponse,
  SplashGuessResponse,
  SplashSpriteResponse,
} from "./api";

type Success<T> = Extract<T, { status: "success" }>;
type Failure<T> = Extract<T, { status: "error" }>;
type LegacyListError = { status: "error"; error: unknown };
type OptionalKeys<T> = {
  [K in keyof T]-?: Record<never, never> extends Pick<T, K> ? K : never;
}[keyof T];

// These run as compile-time checks; typeHygiene.test.ts turns a strict tsc error in this file into a failing assertion.
describe("game API response types", () => {
  it("ApiErrorResponse and ApiSuccess mirror backend/types/api.ts", () => {
    expectTypeOf<ApiErrorResponse["status"]>().toEqualTypeOf<"error">();
    expectTypeOf<ApiErrorResponse["message"]>().toEqualTypeOf<string>();
    expectTypeOf<keyof ApiErrorResponse>().toEqualTypeOf<
      "status" | "message"
    >();
    expectTypeOf<OptionalKeys<ApiErrorResponse>>().toBeNever();
    expectTypeOf<
      ApiSuccess<{ n: number }>["status"]
    >().toEqualTypeOf<"success">();
    expectTypeOf<ApiSuccess<{ n: number }>["n"]>().toEqualTypeOf<number>();
  });

  it("ChampionComparison is defined once with partial matches and the release-year direction", () => {
    expectTypeOf<keyof ChampionComparison>().toEqualTypeOf<
      | "sameResource"
      | "sameGender"
      | "sameReleaseYear"
      | "samePosition"
      | "sameRangeType"
      | "sameRegion"
      | "sameGenre"
      | "sameDamageType"
    >();
    expectTypeOf<ChampionComparison["sameResource"]>().toEqualTypeOf<boolean>();
    expectTypeOf<ChampionComparison["sameGender"]>().toEqualTypeOf<boolean>();
    expectTypeOf<ChampionComparison["sameReleaseYear"]>().toEqualTypeOf<
      "=" | "<" | ">"
    >();
    expectTypeOf<ChampionComparison["samePosition"]>().toEqualTypeOf<
      boolean | "partial"
    >();
    expectTypeOf<ChampionComparison["sameRangeType"]>().toEqualTypeOf<
      boolean | "partial"
    >();
    expectTypeOf<ChampionComparison["sameRegion"]>().toEqualTypeOf<
      boolean | "partial"
    >();
    expectTypeOf<ChampionComparison["sameGenre"]>().toEqualTypeOf<
      boolean | "partial"
    >();
    expectTypeOf<ChampionComparison["sameDamageType"]>().toEqualTypeOf<
      boolean | "partial"
    >();
    expectTypeOf<HistoryChampionComparison>().toEqualTypeOf<ChampionComparison>();
    expectTypeOf<ChampionComparisonResult>().toEqualTypeOf<
      [ChampionInfo, ChampionComparison]
    >();
    expectTypeOf<
      Parameters<typeof addToChampionGuessHistory>[0]
    >().toEqualTypeOf<ChampionComparisonResult>();
    expectTypeOf<
      ComponentProps<typeof ChampionDetails>["similarites"]
    >().toEqualTypeOf<ChampionComparison>();
  });

  it("GET /champions", () => {
    type Ok = Success<ChampionsResponse>;
    expectTypeOf<Ok>().not.toBeNever();
    expectTypeOf<Ok["status"]>().toEqualTypeOf<"success">();
    expectTypeOf<keyof Ok["champions"][number]>().toEqualTypeOf<
      "value" | "image"
    >();
    expectTypeOf<Ok["champions"][number]["value"]>().toEqualTypeOf<
      string | null
    >();
    expectTypeOf<Ok["champions"][number]["image"]>().toEqualTypeOf<
      string | null
    >();
    expectTypeOf<Failure<ChampionsResponse>>().not.toBeNever();
    expectTypeOf<Failure<ChampionsResponse>>().not.toHaveProperty("champions");
    expectTypeOf<ApiErrorResponse>().toExtend<ChampionsResponse>();
    expectTypeOf<LegacyListError>().toExtend<ChampionsResponse>();
    expectTypeOf<Failure<ChampionsResponse>>().toEqualTypeOf<
      ApiErrorResponse | LegacyListError
    >();
  });

  it("POST /guess", () => {
    type Ok = Success<ChampionGuessResponse>;
    type Err = Failure<ChampionGuessResponse>;
    expectTypeOf<Ok>().not.toBeNever();
    expectTypeOf<Ok["status"]>().toEqualTypeOf<"success">();
    expectTypeOf<Ok["correctGuess"]>().toEqualTypeOf<boolean>();
    expectTypeOf<Ok["properties"]["length"]>().toEqualTypeOf<2>();
    expectTypeOf<Ok["properties"][1]>().toEqualTypeOf<ChampionComparison>();
    expectTypeOf<Ok["properties"][1]["samePosition"]>().toEqualTypeOf<
      boolean | "partial"
    >();
    expectTypeOf<Ok["properties"][1]["sameReleaseYear"]>().toEqualTypeOf<
      "=" | "<" | ">"
    >();
    expectTypeOf<Ok["guessCount"]>().toEqualTypeOf<number>();
    expectTypeOf<Exclude<Ok["title"], undefined>>().toEqualTypeOf<
      string | null
    >();
    expectTypeOf<OptionalKeys<Ok>>().toEqualTypeOf<"title">();
    expectTypeOf<Err>().not.toBeNever();
    expectTypeOf<Err["message"]>().toEqualTypeOf<string>();
    expectTypeOf<keyof Err>().toEqualTypeOf<"status" | "message">();
    expectTypeOf<Err>().not.toHaveProperty("correctGuess");
  });

  it("GET /items and GET /oldItems", () => {
    expectTypeOf<Success<ItemsResponse>>().not.toBeNever();
    expectTypeOf<
      keyof Success<ItemsResponse>["items"][number]
    >().toEqualTypeOf<"value">();
    expectTypeOf<
      Success<ItemsResponse>["items"][number]["value"]
    >().toEqualTypeOf<string>();
    expectTypeOf<Failure<ItemsResponse>>().not.toBeNever();
    expectTypeOf<Failure<ItemsResponse>>().not.toHaveProperty("items");
    expectTypeOf<Failure<ItemsResponse>>().not.toHaveProperty("message");
    expectTypeOf<keyof Failure<ItemsResponse>>().toEqualTypeOf<
      "status" | "error"
    >();
    expectTypeOf<Failure<ItemsResponse>["error"]>().toEqualTypeOf<unknown>();
    expectTypeOf<Failure<ItemsResponse>>().toEqualTypeOf<LegacyListError>();

    expectTypeOf<Success<OldItemsResponse>>().not.toBeNever();
    expectTypeOf<
      keyof Success<OldItemsResponse>["items"][number]
    >().toEqualTypeOf<"value">();
    expectTypeOf<
      Success<OldItemsResponse>["items"][number]["value"]
    >().toEqualTypeOf<string>();
    expectTypeOf<Failure<OldItemsResponse>>().not.toBeNever();
    expectTypeOf<Failure<OldItemsResponse>>().not.toHaveProperty("items");
    expectTypeOf<Failure<OldItemsResponse>>().not.toHaveProperty("message");
    expectTypeOf<keyof Failure<OldItemsResponse>>().toEqualTypeOf<
      "status" | "error"
    >();
    expectTypeOf<Failure<OldItemsResponse>["error"]>().toEqualTypeOf<unknown>();
    expectTypeOf<Failure<OldItemsResponse>>().toEqualTypeOf<LegacyListError>();
  });

  it("GET /item, /oldItem, /splash and /ability sprites", () => {
    expectTypeOf<Success<ItemSpriteResponse>>().not.toBeNever();
    expectTypeOf<
      Success<ItemSpriteResponse>["result"]
    >().toEqualTypeOf<number>();
    expectTypeOf<
      Failure<ItemSpriteResponse>["message"]
    >().toEqualTypeOf<string>();
    expectTypeOf<keyof Failure<ItemSpriteResponse>>().toEqualTypeOf<
      "status" | "message"
    >();

    expectTypeOf<Success<OldItemSpriteResponse>>().not.toBeNever();
    expectTypeOf<
      Success<OldItemSpriteResponse>["result"]
    >().toEqualTypeOf<string>();
    expectTypeOf<keyof Failure<OldItemSpriteResponse>>().toEqualTypeOf<
      "status" | "message"
    >();

    expectTypeOf<Success<SplashSpriteResponse>>().not.toBeNever();
    expectTypeOf<
      Success<SplashSpriteResponse>["result"]
    >().toEqualTypeOf<string>();
    expectTypeOf<keyof Failure<SplashSpriteResponse>>().toEqualTypeOf<
      "status" | "message"
    >();

    expectTypeOf<Success<AbilitySpriteResponse>>().not.toBeNever();
    expectTypeOf<
      Success<AbilitySpriteResponse>["result"]
    >().toEqualTypeOf<string>();
    expectTypeOf<keyof Failure<AbilitySpriteResponse>>().toEqualTypeOf<
      "status" | "message"
    >();
  });

  it("POST /item", () => {
    type Ok = Success<ItemGuessResponse>;
    expectTypeOf<Ok>().not.toBeNever();
    expectTypeOf<Ok["correctGuess"]>().toEqualTypeOf<boolean>();
    expectTypeOf<Ok["itemId"]>().toEqualTypeOf<number>();
    expectTypeOf<Ok["name"]>().toEqualTypeOf<string>();
    expectTypeOf<Ok["guessCount"]>().toEqualTypeOf<number>();
    expectTypeOf<OptionalKeys<Ok>>().toBeNever();
    expectTypeOf<keyof Failure<ItemGuessResponse>>().toEqualTypeOf<
      "status" | "message"
    >();
    expectTypeOf<
      Failure<ItemGuessResponse>["message"]
    >().toEqualTypeOf<string>();
  });

  it("POST /oldItem", () => {
    type Ok = Success<OldItemGuessResponse>;
    expectTypeOf<Ok>().not.toBeNever();
    expectTypeOf<Ok["correctGuess"]>().toEqualTypeOf<boolean>();
    expectTypeOf<Ok["itemId"]>().toEqualTypeOf<string | null>();
    expectTypeOf<Ok["name"]>().toEqualTypeOf<string>();
    expectTypeOf<Ok["guessCount"]>().toEqualTypeOf<number>();
    expectTypeOf<OptionalKeys<Ok>>().toBeNever();
    expectTypeOf<keyof Failure<OldItemGuessResponse>>().toEqualTypeOf<
      "status" | "message"
    >();
  });

  it("POST /splash", () => {
    type Ok = Success<SplashGuessResponse>;
    expectTypeOf<Ok>().not.toBeNever();
    expectTypeOf<Ok["correctGuess"]>().toEqualTypeOf<boolean>();
    expectTypeOf<Ok["championKey"]>().toEqualTypeOf<string | null>();
    expectTypeOf<Exclude<Ok["name"], undefined>>().toEqualTypeOf<
      string | null
    >();
    expectTypeOf<Exclude<Ok["title"], undefined>>().toEqualTypeOf<
      string | null
    >();
    expectTypeOf<Ok["guessCount"]>().toEqualTypeOf<number>();
    expectTypeOf<OptionalKeys<Ok>>().toEqualTypeOf<"name" | "title">();
    expectTypeOf<keyof Failure<SplashGuessResponse>>().toEqualTypeOf<
      "status" | "message"
    >();
  });

  it("POST /ability", () => {
    type Ok = Success<AbilityGuessResponse>;
    expectTypeOf<Ok>().not.toBeNever();
    expectTypeOf<Ok["correctGuess"]>().toEqualTypeOf<boolean>();
    expectTypeOf<Ok["championKey"]>().toEqualTypeOf<string | null>();
    expectTypeOf<Ok["name"]>().toEqualTypeOf<string | null>();
    expectTypeOf<
      Exclude<Ok["abilityName"], undefined>
    >().toEqualTypeOf<string>();
    expectTypeOf<Ok["guessCount"]>().toEqualTypeOf<number>();
    expectTypeOf<OptionalKeys<Ok>>().toEqualTypeOf<"abilityName">();
    expectTypeOf<keyof Failure<AbilityGuessResponse>>().toEqualTypeOf<
      "status" | "message"
    >();
  });

  it("GET /config", () => {
    type Clue = Success<ClueConfigResponse>["config"]["clue"];
    expectTypeOf<Success<ClueConfigResponse>>().not.toBeNever();
    expectTypeOf<keyof Clue>().toEqualTypeOf<
      "champion" | "ability" | "splash"
    >();
    expectTypeOf<keyof Clue["champion"]>().toEqualTypeOf<
      "abilityClueThreshold" | "splashClueThreshold"
    >();
    expectTypeOf<
      Clue["champion"]["abilityClueThreshold"]
    >().toEqualTypeOf<number>();
    expectTypeOf<
      Clue["champion"]["splashClueThreshold"]
    >().toEqualTypeOf<number>();
    expectTypeOf<
      keyof Clue["ability"]
    >().toEqualTypeOf<"splashClueThreshold">();
    expectTypeOf<
      Clue["ability"]["splashClueThreshold"]
    >().toEqualTypeOf<number>();
    expectTypeOf<
      keyof Clue["splash"]
    >().toEqualTypeOf<"abilityClueThreshold">();
    expectTypeOf<
      Clue["splash"]["abilityClueThreshold"]
    >().toEqualTypeOf<number>();
    expectTypeOf<keyof Failure<ClueConfigResponse>>().toEqualTypeOf<
      "status" | "message"
    >();
  });

  it("GET /clue/*", () => {
    type Ok = Success<ClueResponse>;
    type Clue = Exclude<Ok["clue"], null>;
    expectTypeOf<Ok>().not.toBeNever();
    expectTypeOf<null>().toExtend<Ok["clue"]>();
    expectTypeOf<keyof Clue>().toEqualTypeOf<"type" | "data">();
    expectTypeOf<Clue["type"]>().toEqualTypeOf<"splash_art" | "ability">();
    expectTypeOf<Clue["data"]>().toEqualTypeOf<string>();
    expectTypeOf<Exclude<Ok["message"], undefined>>().toEqualTypeOf<string>();
    expectTypeOf<OptionalKeys<Ok>>().toEqualTypeOf<"message">();
    expectTypeOf<keyof Failure<ClueResponse>>().toEqualTypeOf<
      "status" | "message"
    >();
  });

  it("request bodies mirror the backend schemas", () => {
    expectTypeOf<GuessBody>().toEqualTypeOf<{ guess: string }>();
    expectTypeOf<ChangeNicknameBody>().toEqualTypeOf<{ nickname: string }>();
  });

  it("user and scoreboard endpoints", () => {
    expectTypeOf<Success<MessageResponse>["message"]>().toEqualTypeOf<string>();
    expectTypeOf<
      Success<CreateUserResponse>["token"]
    >().toEqualTypeOf<string>();
    expectTypeOf<Success<CheckUserResponse>["player"]["score"]>().toBeNumber();
    expectTypeOf<
      Success<CheckUserResponse>["player"]["user_rank"]
    >().toEqualTypeOf<number | "n/a">();
    expectTypeOf<
      Success<ScoreboardResponse>["scores"][number]["nickname"]
    >().toEqualTypeOf<string>();
  });
});

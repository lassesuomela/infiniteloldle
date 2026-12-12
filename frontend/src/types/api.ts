import type { ChampionInfo } from "../components/history";

export type ApiStatus = "success" | "error";

export interface ApiErrorResponse {
  status: "error";
  message: string;
}

export type ApiSuccess<T> = { status: "success" } & T;

export interface ChampionOption {
  value: string;
  label: string;
  image: string;
}

export interface ChampionComparison {
  sameResource: boolean;
  sameGender: boolean;
  sameReleaseYear: "=" | "<" | ">";
  samePosition: boolean | "partial";
  sameRangeType: boolean | "partial";
  sameRegion: boolean | "partial";
  sameGenre: boolean | "partial";
  sameDamageType: boolean | "partial";
}

export interface ChampionListItem {
  value: string | null;
  image: string | null;
}

export type ChampionsResponse =
  | ApiSuccess<{ champions: ChampionListItem[] }>
  | ApiErrorResponse;

export type ChampionGuessResponse =
  | ApiSuccess<{
      correctGuess: boolean;
      properties: [ChampionInfo, ChampionComparison];
      guessCount: number;
      title?: string | null;
    }>
  | ApiErrorResponse;

export type ItemsResponse =
  | ApiSuccess<{ items: { value: string }[] }>
  | ApiErrorResponse;
export type OldItemsResponse = ItemsResponse;

export type ItemSpriteResponse =
  | ApiSuccess<{ result: number }>
  | ApiErrorResponse;
export type OldItemSpriteResponse =
  | ApiSuccess<{ result: string }>
  | ApiErrorResponse;
export type SplashSpriteResponse = OldItemSpriteResponse;
export type AbilitySpriteResponse = OldItemSpriteResponse;

export type ItemGuessResponse =
  | ApiSuccess<{
      correctGuess: boolean;
      itemId: number;
      name: string;
      guessCount: number;
    }>
  | ApiErrorResponse;

export type OldItemGuessResponse =
  | ApiSuccess<{
      correctGuess: boolean;
      itemId: string | null;
      name: string;
      guessCount: number;
    }>
  | ApiErrorResponse;

export type SplashGuessResponse =
  | ApiSuccess<{
      correctGuess: boolean;
      championKey: string | null;
      name?: string | null;
      title?: string | null;
      guessCount: number;
    }>
  | ApiErrorResponse;

export type AbilityGuessResponse =
  | ApiSuccess<{
      correctGuess: boolean;
      championKey: string | null;
      name: string | null;
      abilityName?: string;
      guessCount: number;
    }>
  | ApiErrorResponse;

export type ClueConfigResponse =
  | ApiSuccess<{
      config: {
        clue: {
          champion: {
            abilityClueThreshold: number;
            splashClueThreshold: number;
          };
          ability: { splashClueThreshold: number };
          splash: { abilityClueThreshold: number };
        };
      };
    }>
  | ApiErrorResponse;

export type ClueResponse =
  | ApiSuccess<{
      clue: { type: "splash_art" | "ability"; data: string } | null;
      message?: string;
    }>
  | ApiErrorResponse;

import type { z } from "zod";
import type * as requests from "../schemas/requests";
import type * as responses from "../schemas/responses";

export type GuessBody = z.infer<typeof requests.guessBody>;
export type ChangeNicknameBody = z.infer<typeof requests.changeNicknameBody>;

export type ApiErrorResponse = z.infer<typeof responses.apiError>;
export type ApiLegacyErrorResponse = z.infer<typeof responses.apiLegacyError>;
export type ApiSuccess<T> = { status: "success" } & T;

export type ChampionInfo = z.infer<typeof responses.championInfo>;
export type ChampionComparison = z.infer<typeof responses.championComparison>;
export type ChampionComparisonResult = z.infer<
  typeof responses.championComparisonResult
>;
export type ChampionListItem = z.infer<typeof responses.championListItem>;

export type ChampionResult = z.infer<typeof responses.championResult>;
export type ItemResult = z.infer<typeof responses.itemResult>;
export type OldItemResult = z.infer<typeof responses.oldItemResult>;

export type ChampionsResponse = z.infer<typeof responses.champions>;
export type ChampionGuessResponse = z.infer<typeof responses.championGuess>;
export type ItemsResponse = z.infer<typeof responses.items>;
export type OldItemsResponse = ItemsResponse;
export type ItemSpriteResponse = z.infer<typeof responses.imageSprite>;
export type OldItemSpriteResponse = z.infer<typeof responses.imageSprite>;
export type SplashSpriteResponse = OldItemSpriteResponse;
export type AbilitySpriteResponse = OldItemSpriteResponse;
export type ItemGuessResponse = z.infer<typeof responses.itemGuess>;
export type OldItemGuessResponse = z.infer<typeof responses.oldItemGuess>;
export type SplashGuessResponse = z.infer<typeof responses.splashGuess>;
export type AbilityGuessResponse = z.infer<typeof responses.abilityGuess>;
export type ClueConfigResponse = z.infer<typeof responses.clueConfig>;
export type ClueResponse = z.infer<typeof responses.clue>;

export type VersusStatsResponse = z.infer<typeof responses.versusStats>;
export type MessageResponse = z.infer<typeof responses.message>;
export type CreateUserResponse = z.infer<typeof responses.createUser>;
export type Player = z.infer<typeof responses.player>;
export type CheckUserResponse = z.infer<typeof responses.checkUser>;
export type NewPlayerHelp = NonNullable<
  Extract<CheckUserResponse, { status: "success" }>["player"]["newPlayerHelp"]
>;
export type ScoreboardResponse = z.infer<typeof responses.scoreboard>;

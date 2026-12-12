import type { ChampionComparison, ChampionInfo } from "../components/history";

export type ApiStatus = "success" | "error";

export interface ApiErrorResponse {
  status: "error";
  message?: string;
}

export interface ChampionOption {
  value: string;
  label: string;
  image: string;
}

export interface ChampionListItem {
  value: string;
  image: string;
}

export interface ChampionsResponse {
  status: ApiStatus;
  champions: ChampionListItem[];
}

export interface ChampionGuessResponse {
  status: ApiStatus;
  correctGuess: boolean;
  properties: [ChampionInfo, ChampionComparison];
  guessCount?: number;
  title: string;
}

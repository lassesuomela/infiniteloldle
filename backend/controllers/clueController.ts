import type { Request, Response } from "express";
import clueConfig from "../configs/clues";
import { getAuthUser } from "../middleware/authUser";
import {
  abilitySplashClue,
  championAbilityClue,
  championSplashClue,
  getClue,
  splashAbilityClue,
  type ClueDefinition,
} from "../services/clues/clues";
import type { ApiSuccessBody } from "../types/api";
import { setCacheHeaders } from "./cacheHeaders";

type ClueBody = ApiSuccessBody<{
  clue: { type: ClueDefinition["type"]; data: string } | null;
  message?: string;
}>;
type ClueConfigBody = ApiSuccessBody<{
  config: { clue: typeof clueConfig };
}>;

const clueHandler =
  (definition: ClueDefinition) =>
  async (req: Request, res: Response<ClueBody>) => {
    const clue = await getClue(definition, getAuthUser(req));
    if (!clue) {
      res.json({
        status: "success",
        clue: null,
        message: "Not enough guesses to unlock clue",
      });
      return;
    }
    setCacheHeaders(res, clue.image);
    res.json({
      status: "success",
      clue: { type: clue.type, data: clue.image.value },
    });
  };

export const getChampionSplashClue = clueHandler(championSplashClue);
export const getChampionAbilityClue = clueHandler(championAbilityClue);
export const getSplashAbilityClue = clueHandler(splashAbilityClue);
export const getAbilitySplashClue = clueHandler(abilitySplashClue);

export const getClueConfig = (_req: Request, res: Response<ClueConfigBody>) => {
  res.json({ status: "success", config: { clue: clueConfig } });
};

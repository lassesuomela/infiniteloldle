import type { Request, Response } from "express";
import { getAuthUser } from "../middleware/authUser";
import type { GuessBody } from "../schemas/guess";
import { submitGuess } from "../services/guess";
import { abilityMode } from "../services/modes/ability";
import { championMode } from "../services/modes/champion";
import { itemMode } from "../services/modes/item";
import { oldItemMode } from "../services/modes/oldItem";
import { splashMode } from "../services/modes/splash";
import type { GameMode } from "../services/modes/types";
import type { ApiSuccessBody } from "../types/api";

type GuessResult<Feedback> = ApiSuccessBody<
  Feedback & { correctGuess: boolean; guessCount: number }
>;

const guessHandler =
  <Feedback extends object>(mode: GameMode<Feedback>) =>
  async (
    req: Request<object, GuessResult<Feedback>, GuessBody>,
    res: Response<GuessResult<Feedback>>,
  ) => {
    res.json(await submitGuess(mode, getAuthUser(req), req.body.guess));
  };

export const guessChampion = guessHandler(championMode);
export const guessSplash = guessHandler(splashMode);
export const guessAbility = guessHandler(abilityMode);
export const guessItem = guessHandler(itemMode);
export const guessOldItem = guessHandler(oldItemMode);

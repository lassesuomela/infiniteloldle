import type { Request, Response } from "express";
import { getAuthUser } from "../middleware/authUser";
import {
  abilityProgress,
  championProgress,
  itemProgress,
  oldItemProgress,
  splashProgress,
} from "../services/modes/progress";
import type { Progress } from "../services/modes/types";
import { rerollTarget } from "../services/reroll";
import type { MessageBody } from "../types/api";

const rerollHandler =
  (progress: Progress, message: string) =>
  async (req: Request, res: Response<MessageBody>) => {
    await rerollTarget(progress, getAuthUser(req));
    res.json({ status: "success", message });
  };

export const rerollChampion = rerollHandler(
  championProgress,
  "Changed guess to champion game",
);
export const rerollSplash = rerollHandler(
  splashProgress,
  "Changed splash guess",
);
export const rerollItem = rerollHandler(itemProgress, "Changed item guess");
export const rerollOldItem = rerollHandler(
  oldItemProgress,
  "Changed old item guess",
);
export const rerollAbility = rerollHandler(
  abilityProgress,
  "Changed ability guess",
);

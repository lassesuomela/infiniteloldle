import type { Request, Response } from "express";
import { getScoreboard } from "../services/scoreboard";
import { setCacheHeaders } from "./cacheHeaders";

export const getTopScores = async (_req: Request, res: Response) => {
  const scoreboard = await getScoreboard();
  setCacheHeaders(res, scoreboard, { miss: true });
  res.json({ status: "success", ...scoreboard.value });
};

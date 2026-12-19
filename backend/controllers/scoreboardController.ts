import type { Request, Response } from "express";
import { getScoreboard } from "../services/scoreboard";
import type { ApiSuccessBody } from "../types/api";
import { setCacheHeaders } from "./cacheHeaders";

type ScoreboardBody = ApiSuccessBody<
  Awaited<ReturnType<typeof getScoreboard>>["value"]
>;

export const getTopScores = async (
  _req: Request,
  res: Response<ScoreboardBody>,
) => {
  const scoreboard = await getScoreboard();
  setCacheHeaders(res, scoreboard);
  res.json({ status: "success", ...scoreboard.value });
};

import type { Request, Response } from "express";
import { getStats } from "../services/stats/stats";
import type { ApiSuccessBody } from "../types/api";
import { setCacheHeaders } from "./cacheHeaders";

type StatsBody = ApiSuccessBody<Awaited<ReturnType<typeof getStats>>["value"]>;

export const getStatistics = async (
  _req: Request,
  res: Response<StatsBody>,
) => {
  const stats = await getStats();
  setCacheHeaders(res, stats);
  res.json({ status: "success", ...stats.value });
};

import type { Request, Response } from "express";
import { getStats } from "../services/stats/stats";
import { setCacheHeaders } from "./cacheHeaders";

export const getStatistics = async (_req: Request, res: Response) => {
  const stats = await getStats();
  setCacheHeaders(res, stats, { miss: true });
  res.json({ status: "success", ...stats.value });
};

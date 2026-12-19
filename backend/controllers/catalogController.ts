import type { Request, Response } from "express";
import { listChampions, listItems, listOldItems } from "../services/catalog";
import type { ApiSuccessBody } from "../types/api";
import { setCacheHeaders } from "./cacheHeaders";

type Listed<List extends () => Promise<{ value: unknown }>> = Awaited<
  ReturnType<List>
>["value"];
type ChampionsBody = ApiSuccessBody<{
  champions: Listed<typeof listChampions>;
}>;
type ItemsBody = ApiSuccessBody<{ items: Listed<typeof listItems> }>;

export const getChampions = async (
  _req: Request,
  res: Response<ChampionsBody>,
) => {
  const champions = await listChampions();
  setCacheHeaders(res, champions);
  res.json({ status: "success", champions: champions.value });
};

export const getItems = async (_req: Request, res: Response<ItemsBody>) => {
  const items = await listItems();
  setCacheHeaders(res, items);
  res.json({ status: "success", items: items.value });
};

export const getOldItems = async (_req: Request, res: Response<ItemsBody>) => {
  const items = await listOldItems();
  setCacheHeaders(res, items);
  res.json({ status: "success", items: items.value });
};

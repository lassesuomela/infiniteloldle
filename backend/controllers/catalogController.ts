import type { Request, Response } from "express";
import { listChampions, listItems, listOldItems } from "../services/catalog";
import { setCacheHeaders } from "./cacheHeaders";

export const getChampions = async (_req: Request, res: Response) => {
  const champions = await listChampions();
  setCacheHeaders(res, champions, { miss: true });
  res.json({ status: "success", champions: champions.value });
};

export const getItems = async (_req: Request, res: Response) => {
  const items = await listItems();
  setCacheHeaders(res, items, { miss: true });
  res.json({ status: "success", items: items.value });
};

export const getOldItems = async (_req: Request, res: Response) => {
  const items = await listOldItems();
  setCacheHeaders(res, items, { remaining: true });
  res.json({ status: "success", items: items.value });
};

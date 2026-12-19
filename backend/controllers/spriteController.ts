import type { Request, Response } from "express";
import { getAuthUser } from "../middleware/authUser";
import {
  getCurrentItemId,
  getCurrentOldItemSprite,
} from "../services/currentItem";
import type { Cached } from "../services/responseCache";
import { getAbilitySprite, getSplashArt } from "../services/sprites";
import { setCacheHeaders } from "./cacheHeaders";

const send = (res: Response, sprite: Cached<string>) => {
  setCacheHeaders(res, sprite);
  res.json({ status: "success", result: sprite.value });
};

export const getSplash = async (req: Request, res: Response) => {
  send(res, await getSplashArt(getAuthUser(req)));
};

export const getAbility = async (req: Request, res: Response) => {
  send(res, await getAbilitySprite(getAuthUser(req)));
};

// Not behind authUser: an unknown token answers 200 rather than 401 here.
export const getItem = async (req: Request, res: Response) => {
  const result = await getCurrentItemId(req.token ?? "");
  res.json({ status: "success", result });
};

export const getOldItem = async (req: Request, res: Response) => {
  send(res, await getCurrentOldItemSprite(req.token ?? ""));
};

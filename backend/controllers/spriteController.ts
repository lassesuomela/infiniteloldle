import type { Request, Response } from "express";
import { getAuthUser } from "../middleware/authUser";
import { getToken } from "../middleware/token";
import {
  getCurrentItemId,
  getCurrentOldItemSprite,
} from "../services/currentItem";
import type { Cached } from "../services/responseCache";
import { getAbilitySprite, getSplashArt } from "../services/sprites";
import type { ApiSuccessBody } from "../types/api";
import { setCacheHeaders } from "./cacheHeaders";

type SpriteBody = ApiSuccessBody<{ result: string }>;

const send = (res: Response<SpriteBody>, sprite: Cached<string>) => {
  setCacheHeaders(res, sprite);
  res.json({ status: "success", result: sprite.value });
};

export const getSplash = async (req: Request, res: Response<SpriteBody>) => {
  send(res, await getSplashArt(getAuthUser(req)));
};

export const getAbility = async (req: Request, res: Response<SpriteBody>) => {
  send(res, await getAbilitySprite(getAuthUser(req)));
};

// Not behind authUser: an unknown token answers 200 rather than 401 here.
export const getItem = async (
  req: Request,
  res: Response<ApiSuccessBody<{ result: number }>>,
) => {
  const result = await getCurrentItemId(getToken(req));
  res.json({ status: "success", result });
};

export const getOldItem = async (req: Request, res: Response<SpriteBody>) => {
  send(res, await getCurrentOldItemSprite(getToken(req)));
};

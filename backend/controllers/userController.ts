import type { Request, Response } from "express";
import type { ChangeNicknameBody, CreateUserBody } from "../schemas/nickname";
import {
  changeCountry,
  changeNickname,
  deleteAccount,
} from "../services/players/account";
import { createPlayer } from "../services/players/createPlayer";
import { getProfile } from "../services/players/profile";
import { getToken } from "../middleware/token";
import type { ApiErrorBody, ApiSuccessBody, MessageBody } from "../types/api";
import { setCacheHeaders } from "./cacheHeaders";

type CreateBody = ApiSuccessBody<{ token: string }>;
type Player = NonNullable<Awaited<ReturnType<typeof getProfile>>["value"]>;
type UserBody =
  ApiErrorBody | ApiSuccessBody<{ message: string; player: Player }>;

// Only createUser is public. The others answer 200 or 500 for an unknown token
// instead of authUser's 401, which the frontend relies on.
export const createUser = async (
  req: Request<object, CreateBody, CreateUserBody>,
  res: Response<CreateBody>,
) => {
  const token = await createPlayer(req.body.nickname, req.get("cf-ipcountry"));
  res.json({ status: "success", token });
};

export const getUser = async (req: Request, res: Response<UserBody>) => {
  const profile = await getProfile(getToken(req));
  if (!profile.value) {
    res
      .status(500)
      .json({ status: "error", message: "Error on fetching user" });
    return;
  }
  setCacheHeaders(res, profile);
  res.json({
    status: "success",
    message: "Token is valid",
    player: profile.value,
  });
};

export const updateNickname = async (
  req: Request<object, MessageBody, ChangeNicknameBody>,
  res: Response<MessageBody>,
) => {
  await changeNickname(getToken(req), req.body.nickname);
  res.json({ status: "success", message: "Nickname updated" });
};

export const updateCountry = async (
  req: Request,
  res: Response<MessageBody>,
) => {
  await changeCountry(getToken(req), req.get("cf-ipcountry"));
  res.json({ status: "success", message: "Country updated" });
};

export const deleteUser = async (req: Request, res: Response<MessageBody>) => {
  await deleteAccount(getToken(req));
  res.json({ status: "success", message: "Account deleted" });
};

import type { Request, Response } from "express";
import type { ChangeNicknameBody, CreateUserBody } from "../schemas/nickname";
import {
  changeCountry,
  changeNickname,
  deleteAccount,
} from "../services/players/account";
import { createPlayer } from "../services/players/createPlayer";
import { getProfile } from "../services/players/profile";
import { setCacheHeaders } from "./cacheHeaders";

// Only createUser is public. The others answer 200 or 500 for an unknown token
// instead of authUser's 401, which the frontend relies on.
export const createUser = async (
  req: Request<object, unknown, CreateUserBody>,
  res: Response,
) => {
  const token = await createPlayer(req.body.nickname, req.get("cf-ipcountry"));
  res.json({ status: "success", token });
};

export const getUser = async (req: Request, res: Response) => {
  const profile = await getProfile(req.token ?? "");
  if (!profile.value) {
    res
      .status(500)
      .json({ status: "error", message: "Error on fetching user" });
    return;
  }
  setCacheHeaders(res, profile, { remaining: true, miss: true });
  res.json({
    status: "success",
    message: "Token is valid",
    player: profile.value,
  });
};

export const updateNickname = async (
  req: Request<object, unknown, ChangeNicknameBody>,
  res: Response,
) => {
  await changeNickname(req.token ?? "", req.body.nickname);
  res.json({ status: "success", message: "Nickname updated" });
};

export const updateCountry = async (req: Request, res: Response) => {
  await changeCountry(req.token ?? "", req.get("cf-ipcountry"));
  res.json({ status: "success", message: "Country updated" });
};

export const deleteUser = async (req: Request, res: Response) => {
  await deleteAccount(req.token ?? "");
  res.json({ status: "success", message: "Account deleted" });
};

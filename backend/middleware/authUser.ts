import type { NextFunction, Request, Response } from "express";
import type { users } from "../generated/prisma";
import * as userV2 from "../models/v2/user";

export async function authUser(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const user = req.token ? await userV2.findByToken(req.token) : null;
  if (!user) {
    res.status(401).json({ status: "error", message: "Token is invalid" });
    return;
  }
  req.user = user;
  next();
}

export function getAuthUser(req: Pick<Request, "user">): users {
  if (!req.user) {
    throw new Error("authUser middleware did not run for this route");
  }
  return req.user;
}

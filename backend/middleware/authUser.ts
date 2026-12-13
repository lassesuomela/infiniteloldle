import type { NextFunction, Request, Response } from "express";
import type { users } from "../generated/prisma";

export async function authUser(
  _req: Request,
  _res: Response,
  _next: NextFunction,
): Promise<void> {
  throw new Error("not implemented");
}

export function getAuthUser(_req: Request): users {
  throw new Error("not implemented");
}

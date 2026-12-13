import type { users } from "../generated/prisma";

declare global {
  namespace Express {
    interface Request {
      token?: string;
      clientIp?: string;
      user?: users;
    }
  }
}

export {};

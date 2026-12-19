import type { users } from "../generated/prisma";

declare global {
  namespace Express {
    // Declaration merging needs an interface.
    // oxlint-disable-next-line typescript/consistent-type-definitions
    interface Request {
      token?: string;
      clientIp?: string;
      user?: users;
    }
  }
}

export {};

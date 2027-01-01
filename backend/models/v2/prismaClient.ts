import { PrismaClient, type Prisma } from "../../generated/prisma";

export const prisma = new PrismaClient();

// The shared client or a transaction on it.
export type Db = Prisma.TransactionClient;

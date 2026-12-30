import { prisma } from "./prismaClient";

/** Remembers a patch as imported; recording the same one again changes nothing. */
export async function record(version: string) {
  await prisma.lol_patches.upsert({
    where: { version },
    create: { version },
    update: {},
  });
}

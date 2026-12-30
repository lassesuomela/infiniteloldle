import { prisma } from "./prismaClient";

export async function findById(id: number) {
  return prisma.skins.findUnique({
    where: { id },
    include: {
      champion: true,
    },
  });
}

export async function findByChampionId(championId: number) {
  return prisma.skins.findMany({ where: { championId } });
}

export async function findAllKeys() {
  return prisma.skins.findMany({ select: { championId: true, key: true } });
}

export async function createForChampion(
  championId: number,
  skins: { key: string; name: string }[],
) {
  await prisma.skins.createMany({
    data: skins.map((skin) => ({ championId, ...skin })),
  });
}

/** Sets every champion's `skinCount` to the number of skins it has. */
export async function syncSkinCounts() {
  await prisma.$executeRaw`
    UPDATE champions c
    SET c.skinCount = (SELECT COUNT(*) FROM skins s WHERE s.championId = c.id)`;
}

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

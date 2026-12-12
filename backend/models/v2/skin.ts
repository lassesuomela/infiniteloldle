import { prisma } from "./prismaClient";

export async function findById(id: number) {
  return prisma.skins.findUnique({
    where: { id },
    include: {
      champion: true,
    },
  });
}

export async function findByName(name: string) {
  return prisma.skins.findFirst({ where: { name } });
}

export async function findByChampionId(championId: number) {
  return prisma.skins.findMany({ where: { championId } });
}

export async function findByChampionIdAndKey(championId: number, key: string) {
  return prisma.skins.findFirst({ where: { championId, key } });
}

export async function findAll() {
  return prisma.skins.findMany();
}

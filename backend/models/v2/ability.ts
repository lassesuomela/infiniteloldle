import { AbilityKey } from "../../generated/prisma";
import { prisma } from "./prismaClient";

export async function findById(id: number) {
  return prisma.abilities.findUnique({
    where: { id },
    include: {
      champion: true,
    },
  });
}

export async function findByName(name: string) {
  return prisma.abilities.findFirst({ where: { name } });
}

export async function findByChampionId(championId: number) {
  return prisma.abilities.findMany({ where: { championId } });
}

export async function findByChampionIdAndKey(
  championId: number,
  key: AbilityKey,
) {
  return prisma.abilities.findFirst({ where: { championId, key } });
}

export async function findAll() {
  return prisma.abilities.findMany();
}

export async function findAllIds() {
  const abilities = await prisma.abilities.findMany({
    select: { id: true },
  });
  return abilities.map((a) => a.id);
}

export async function findByChampionName(championName: string) {
  const champion = await prisma.champions.findUnique({
    where: { name: championName },
  });

  if (!champion) {
    return null;
  }

  return prisma.abilities.findMany({
    where: { championId: champion.id },
  });
}

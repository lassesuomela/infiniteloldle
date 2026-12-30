import type { AbilityKey } from "../../generated/prisma";
import { prisma } from "./prismaClient";

export async function findById(id: number) {
  return prisma.abilities.findUnique({
    where: { id },
    include: {
      champion: true,
    },
  });
}

export async function findByChampionId(championId: number) {
  return prisma.abilities.findMany({ where: { championId } });
}

export async function findAllIds() {
  const abilities = await prisma.abilities.findMany({
    select: { id: true },
  });
  return abilities.map((a) => a.id);
}

export async function findAllKeys() {
  return prisma.abilities.findMany({ select: { championId: true, key: true } });
}

export async function createForChampion(
  championId: number,
  abilities: { key: AbilityKey; name: string }[],
) {
  await prisma.abilities.createMany({
    data: abilities.map((ability) => ({ championId, ...ability })),
  });
}

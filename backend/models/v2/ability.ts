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

import { prisma } from "./prismaClient";

export async function findById(id: number) {
  return prisma.champions.findUnique({ where: { id } });
}

export async function findByName(name: string) {
  return prisma.champions.findFirst({ where: { name } });
}

export async function findAll() {
  return prisma.champions.findMany();
}

export async function findAllIds() {
  const champs = await prisma.champions.findMany({ select: { id: true } });
  return champs.map((c) => c.id);
}

export async function findAllNamesAndKeys() {
  return prisma.champions.findMany({
    select: { name: true, championKey: true },
  });
}

import type { Prisma } from "../../generated/prisma";
import { prisma } from "./prismaClient";

export async function findById(id: number) {
  return prisma.champions.findUnique({ where: { id } });
}

export async function findByName(name: string) {
  return prisma.champions.findFirst({ where: { name } });
}

export async function findByKey(championKey: string) {
  return prisma.champions.findFirst({ where: { championKey } });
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

export async function create(data: Prisma.championsUncheckedCreateInput) {
  return prisma.champions.create({ data });
}

export async function updateById(
  id: number,
  data: Prisma.championsUpdateInput,
) {
  return prisma.champions.update({ where: { id }, data });
}

export async function updateByName(
  name: string,
  data: Prisma.championsUpdateInput,
) {
  return prisma.champions.update({ where: { name }, data });
}

export async function deleteById(id: number) {
  return prisma.champions.delete({ where: { id } });
}

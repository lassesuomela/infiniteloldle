import { prisma } from "./prismaClient";

export async function findById(id: number) {
  return prisma.old_items.findUnique({ where: { id } });
}

export async function findByName(name: string) {
  return prisma.old_items.findUnique({ where: { name } });
}

export async function findAllIds() {
  const items = await prisma.old_items.findMany({ select: { id: true } });
  return items.map((item) => item.id);
}

export async function findAllNames() {
  const items = await prisma.old_items.findMany({ select: { name: true } });
  return items.map((item) => item.name);
}

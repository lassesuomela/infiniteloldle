import { prisma } from "./prismaClient";

export async function findByItemId(itemId: number) {
  return prisma.items.findUnique({ where: { itemId } });
}

export async function findByName(name: string) {
  return prisma.items.findUnique({ where: { name } });
}

export async function findAllItemIds() {
  const items = await prisma.items.findMany({ select: { itemId: true } });
  return items.map((item) => item.itemId);
}

export async function findAllNames() {
  const items = await prisma.items.findMany({ select: { name: true } });
  return items.map((item) => item.name);
}

export async function findAll() {
  return prisma.items.findMany();
}

export async function createMany(items: { itemId: number; name: string }[]) {
  await prisma.items.createMany({ data: items });
}

import type { Prisma } from "../../generated/prisma";
import { prisma } from "./prismaClient";

export async function findById(id: number) {
  return prisma.old_items.findUnique({ where: { id } });
}

export async function findByName(name: string) {
  return prisma.old_items.findUnique({ where: { name } });
}

export async function findByOldItemKey(oldItemKey: string) {
  return prisma.old_items.findFirst({ where: { old_item_key: oldItemKey } });
}

export async function findAll() {
  return prisma.old_items.findMany();
}

export async function findAllIds() {
  const items = await prisma.old_items.findMany({ select: { id: true } });
  return items.map((item) => item.id);
}

export async function findAllNames() {
  const items = await prisma.old_items.findMany({ select: { name: true } });
  return items.map((item) => item.name);
}

export async function create(data: Prisma.old_itemsUncheckedCreateInput) {
  return prisma.old_items.create({ data });
}

export async function updateById(
  id: number,
  data: Prisma.old_itemsUpdateInput,
) {
  return prisma.old_items.update({ where: { id }, data });
}

export async function updateByName(
  name: string,
  data: Prisma.old_itemsUpdateInput,
) {
  return prisma.old_items.update({ where: { name }, data });
}

export async function deleteById(id: number) {
  return prisma.old_items.delete({ where: { id } });
}

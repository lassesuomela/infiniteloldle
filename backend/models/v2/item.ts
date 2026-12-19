import type { Prisma } from "../../generated/prisma";
import { prisma } from "./prismaClient";

export async function findById(id: number) {
  return prisma.items.findUnique({ where: { id } });
}

export async function findByItemId(itemId: number) {
  return prisma.items.findUnique({ where: { itemId } });
}

export async function findByName(name: string) {
  return prisma.items.findUnique({ where: { name } });
}

export async function findAll() {
  return prisma.items.findMany();
}

export async function findAllIds() {
  const items = await prisma.items.findMany({ select: { id: true } });
  return items.map((item) => item.id);
}

export async function findAllItemIds() {
  const items = await prisma.items.findMany({ select: { itemId: true } });
  return items.map((item) => item.itemId);
}

export async function findAllNames() {
  const items = await prisma.items.findMany({ select: { name: true } });
  return items.map((item) => item.name);
}

export async function create(data: Prisma.itemsUncheckedCreateInput) {
  return prisma.items.create({ data });
}

export async function updateById(id: number, data: Prisma.itemsUpdateInput) {
  return prisma.items.update({ where: { id }, data });
}

export async function updateByItemId(
  itemId: number,
  data: Prisma.itemsUpdateInput,
) {
  return prisma.items.update({ where: { itemId }, data });
}

export async function deleteById(id: number) {
  return prisma.items.delete({ where: { id } });
}

export async function deleteByItemId(itemId: number) {
  return prisma.items.delete({ where: { itemId } });
}

import type { AbilityKey } from "../../generated/prisma";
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

export async function findAllWithSkinsAndAbilities() {
  return prisma.champions.findMany({
    include: {
      skins: { select: { key: true, name: true } },
      abilities: { select: { key: true, name: true } },
    },
  });
}

export type NewChampion = {
  championKey: string;
  name: string;
  title: string;
  resource: string;
  rangeType: string;
  gender: number;
  position: string;
  genre: string;
  damageType: string;
  region: string;
  released: string;
  skins: { key: string; name: string }[];
  abilities: { key: AbilityKey; name: string }[];
};

export async function create({ skins, abilities, ...champion }: NewChampion) {
  await prisma.champions.create({
    data: {
      ...champion,
      skinCount: skins.length,
      skins: { create: skins },
      abilities: { create: abilities },
    },
  });
}

export type NewTexts = {
  name?: string;
  title?: string;
  skins: { key: string; name: string }[];
  abilities: { key: AbilityKey; name: string }[];
};

/** Renames in place, so the ids that solved rounds refer to stay the same. */
export async function updateTexts(
  championId: number,
  { skins, abilities, ...champion }: NewTexts,
) {
  await prisma.champions.update({
    where: { id: championId },
    data: {
      ...champion,
      skins: {
        update: skins.map(({ key, name }) => ({
          where: { championId_key: { championId, key } },
          data: { name },
        })),
      },
      abilities: {
        update: abilities.map(({ key, name }) => ({
          where: { championId_key: { championId, key } },
          data: { name },
        })),
      },
    },
  });
}

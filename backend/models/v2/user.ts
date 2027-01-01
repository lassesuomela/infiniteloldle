import type { Prisma, users } from "../../generated/prisma";
import { prisma, type Db } from "./prismaClient";

export async function findByToken(token: string) {
  return prisma.users.findFirst({ where: { token } });
}

export async function findById(id: number) {
  return prisma.users.findUnique({ where: { id } });
}

export async function create(data: Prisma.usersUncheckedCreateInput) {
  return prisma.users.create({ data });
}

export async function updateById(
  id: number,
  data: Prisma.usersUpdateInput,
  db: Db = prisma,
) {
  return db.users.update({ where: { id }, data });
}

// Runs `work` in a transaction that holds the user's row, so calls for one user
// run one at a time. Resolves to null when the user is gone.
// Every query in `work` has to use `db`: another connection would wait for this
// lock, or for a free connection while the pool is full of waiting requests.
export async function withLockedUser<T>(
  id: number,
  work: (db: Db, user: users) => Promise<T>,
): Promise<T | null> {
  return prisma.$transaction(async (tx) => {
    // The lock has to be the first query, because MySQL fixes what the later
    // plain reads of the transaction see at the first one of them.
    const [user] = await tx.$queryRaw<users[]>`
      SELECT * FROM users WHERE id = ${id} FOR UPDATE`;
    return user ? work(tx, user) : null;
  });
}

export async function addSolvedChampion(
  userId: number,
  championId: number,
  guessCount = 0,
  db: Db = prisma,
) {
  return db.userSolvedChampions.create({
    data: { userId, championId, guessCount },
  });
}

export async function addSolvedChampions(
  data: Prisma.UserSolvedChampionsCreateManyInput[],
) {
  return prisma.userSolvedChampions.createMany({
    data,
    skipDuplicates: true,
  });
}

export async function getSolvedChampionIds(userId: number) {
  const solved = await prisma.userSolvedChampions.findMany({
    where: { userId },
    select: { championId: true },
  });
  return solved.map((row) => row.championId);
}

export async function clearSolvedChampions(userId: number, db: Db = prisma) {
  return db.userSolvedChampions.deleteMany({ where: { userId } });
}

export async function addSolvedSplash(
  userId: number,
  championId: number,
  guessCount = 0,
  db: Db = prisma,
) {
  return db.userSolvedSplashes.create({
    data: { userId, championId, guessCount },
  });
}

export async function addSolvedSplashes(
  data: Prisma.UserSolvedSplashesCreateManyInput[],
) {
  return prisma.userSolvedSplashes.createMany({
    data,
    skipDuplicates: true,
  });
}
export async function getSolvedSplashChampionIds(userId: number) {
  const solved = await prisma.userSolvedSplashes.findMany({
    where: { userId },
    select: { championId: true },
  });
  return solved.map((row) => row.championId);
}

export async function clearSolvedSplashes(userId: number, db: Db = prisma) {
  return db.userSolvedSplashes.deleteMany({ where: { userId } });
}

export async function addSolvedItem(
  userId: number,
  itemId: number,
  guessCount = 0,
  db: Db = prisma,
) {
  return db.userSolvedItems.create({
    data: { userId, itemId, guessCount },
  });
}

export async function addSolvedItems(
  data: Prisma.UserSolvedItemsCreateManyInput[],
) {
  return prisma.userSolvedItems.createMany({
    data,
    skipDuplicates: true,
  });
}

export async function getSolvedItemIds(userId: number) {
  const solved = await prisma.userSolvedItems.findMany({
    where: { userId },
    select: { itemId: true },
  });
  return solved.map((row) => row.itemId);
}

export async function clearSolvedItems(userId: number, db: Db = prisma) {
  return db.userSolvedItems.deleteMany({ where: { userId } });
}

export async function addSolvedOldItem(
  userId: number,
  oldItemId: number,
  guessCount = 0,
  db: Db = prisma,
) {
  return db.userSolvedOldItems.create({
    data: { userId, oldItemId, guessCount },
  });
}

export async function addSolvedOldItems(
  data: Prisma.UserSolvedOldItemsCreateManyInput[],
) {
  return prisma.userSolvedOldItems.createMany({
    data,
    skipDuplicates: true,
  });
}

export async function getSolvedOldItemIds(userId: number) {
  const solved = await prisma.userSolvedOldItems.findMany({
    where: { userId },
    select: { oldItemId: true },
  });
  return solved.map((row) => row.oldItemId);
}

export async function clearSolvedOldItems(userId: number, db: Db = prisma) {
  return db.userSolvedOldItems.deleteMany({ where: { userId } });
}

export async function getSolvedAbilityIds(userId: number) {
  const solved = await prisma.userSolvedAbilities.findMany({
    where: { userId },
    select: { abilityId: true },
  });
  return solved.map((row) => row.abilityId);
}

export async function addSolvedAbility(
  userId: number,
  abilityId: number,
  guessCount = 0,
  db: Db = prisma,
) {
  return db.userSolvedAbilities.create({
    data: { userId, abilityId, guessCount },
  });
}

export async function addSolvedAbilities(
  data: Prisma.UserSolvedAbilitiesCreateManyInput[],
) {
  return prisma.userSolvedAbilities.createMany({
    data,
    skipDuplicates: true,
  });
}

export async function clearSolvedAbilities(userId: number, db: Db = prisma) {
  return db.userSolvedAbilities.deleteMany({ where: { userId } });
}

export async function updateByToken(
  token: string,
  data: Prisma.usersUpdateManyMutationInput,
) {
  return prisma.users.updateMany({ where: { token }, data });
}

export async function deleteByToken(token: string) {
  return prisma.users.deleteMany({ where: { token } });
}

export async function findTopByScore(limit: number) {
  return prisma.users.findMany({
    select: {
      nickname: true,
      timestamp: true,
      score: true,
      prestige: true,
      country: true,
    },
    orderBy: { score: "desc" },
    take: limit,
  });
}

export async function count() {
  return prisma.users.count();
}

export async function countPlayers() {
  return prisma.users.count({ where: { score: { gt: 0 } } });
}

export async function countDistinctScoresAbove(score: number) {
  const [row] = await prisma.$queryRaw<{ total: bigint }[]>`
    SELECT COUNT(DISTINCT score) AS total FROM users WHERE score > ${score}`;
  return Number(row?.total ?? 0);
}

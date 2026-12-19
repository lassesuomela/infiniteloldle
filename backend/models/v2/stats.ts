import type { Prisma } from "../../generated/prisma";
import { prisma } from "./prismaClient";

export async function findLatestActivity(limit: number) {
  return prisma.statistics.findMany({
    select: { id: true, date: true, dau: true, requests: true },
    orderBy: { id: "desc" },
    take: limit,
  });
}

export async function findLatestTotals(limit: number) {
  return prisma.statistics.findMany({
    select: { users: true, players: true, date: true },
    orderBy: { id: "desc" },
    take: limit,
  });
}

export async function create(data: Prisma.statisticsCreateInput) {
  return prisma.statistics.create({ data });
}

export async function findTopScores(limit: number) {
  return prisma.users.findMany({
    select: { nickname: true, score: true },
    orderBy: { score: "desc" },
    take: limit,
  });
}

// The sign-up date is stored as M/D/YYYY text, so these compare it in SQL.
export async function findTodaysTopScores(limit: number) {
  return prisma.$queryRaw<{ nickname: string; score: number }[]>`
    SELECT nickname, score FROM users
    WHERE STR_TO_DATE(timestamp, '%m/%d/%Y') = CURDATE()
    ORDER BY score DESC LIMIT ${limit}`;
}

export async function countSignups(daysAgo: number) {
  const [row] = await prisma.$queryRaw<{ total: bigint }[]>`
    SELECT COUNT(*) AS total FROM users
    WHERE STR_TO_DATE(timestamp, '%m/%d/%Y') = CURDATE() - INTERVAL ${daysAgo} DAY`;
  return Number(row?.total ?? 0);
}

export async function findTopCountries(limit: number) {
  const rows = await prisma.$queryRaw<
    { Country: string | null; Players: bigint }[]
  >`
    SELECT country AS Country, COUNT(id) AS Players FROM users
    WHERE score > 0 GROUP BY country ORDER BY Players DESC LIMIT ${limit}`;
  return rows.map((row) => ({
    Country: row.Country,
    Players: Number(row.Players),
  }));
}

export async function findScoreDistribution() {
  const rows = await prisma.$queryRaw<
    { score_range: string; Players: bigint }[]
  >`
    SELECT score_range, COUNT(*) AS Players FROM (
      SELECT CASE
        WHEN score = 0 THEN '0'
        WHEN score BETWEEN 1 AND 5 THEN '1-5'
        WHEN score BETWEEN 6 AND 10 THEN '6-10'
        WHEN score BETWEEN 11 AND 15 THEN '11-15'
        WHEN score BETWEEN 16 AND 30 THEN '16-30'
        WHEN score BETWEEN 31 AND 45 THEN '31-45'
        WHEN score BETWEEN 46 AND 60 THEN '46-60'
        WHEN score BETWEEN 61 AND 75 THEN '61-75'
        WHEN score BETWEEN 76 AND 100 THEN '76-100'
        WHEN score BETWEEN 101 AND 150 THEN '101-150'
        WHEN score BETWEEN 151 AND 200 THEN '151-200'
        WHEN score BETWEEN 201 AND 250 THEN '201-250'
        ELSE '>250'
      END AS score_range, score FROM users
    ) AS subquery
    GROUP BY score_range ORDER BY MIN(score)`;
  return rows.map((row) => ({
    score_range: row.score_range,
    Players: Number(row.Players),
  }));
}

export async function countCatalog() {
  const [items, champions, oldItems, skins] = await Promise.all([
    prisma.items.count(),
    prisma.champions.count(),
    prisma.old_items.count(),
    prisma.skins.count(),
  ]);
  return { items, champions, oldItems, skins };
}

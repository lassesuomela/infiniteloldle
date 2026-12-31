import { prisma, type Db } from "./prismaClient";

export const GameTypes = {
  champion: "champion",
  splash: "splash",
  item: "item",
  oldItem: "oldItem",
  ability: "ability",
};

export const RoundStatuses = {
  inProgress: "in_progress",
  solved: "solved",
  gaveUp: "gave_up",
  abandoned: "abandoned",
};

const normalizeVariantId = (
  targetVariantId: number | null | undefined,
): number | null => (targetVariantId === undefined ? null : targetVariantId);

const fetchLatestPatchVersion = async (db: Db): Promise<string | null> => {
  const latestPatch = await db.lol_patches.findFirst({
    orderBy: { checkedAt: "desc" },
    select: { version: true },
  });
  return latestPatch?.version ?? null;
};

export async function startRound(
  {
    userId,
    gameType,
    targetId,
    targetVariantId = null,
    patchVersion,
  }: {
    userId: number;
    gameType: string;
    targetId: number;
    targetVariantId?: number | null;
    patchVersion?: string | null;
  },
  db: Db = prisma,
) {
  const normalizedVariantId = normalizeVariantId(targetVariantId);
  const existingRound = await db.gameRound.findFirst({
    where: {
      userId,
      gameType,
      targetId,
      targetVariantId: normalizedVariantId,
      status: RoundStatuses.inProgress,
    },
    orderBy: { startedAt: "desc" },
  });

  if (existingRound) {
    return existingRound;
  }

  const resolvedPatchVersion =
    patchVersion === undefined
      ? await fetchLatestPatchVersion(db)
      : patchVersion;

  return db.gameRound.create({
    data: {
      userId,
      gameType,
      targetId,
      targetVariantId: normalizedVariantId,
      patchVersion: resolvedPatchVersion,
    },
  });
}

// Several writes that belong together, so `db` has to be a transaction that holds
// the user's row: parallel guesses would take the same guess number.
export async function recordGuess(
  {
    userId,
    gameType,
    targetId,
    targetVariantId = null,
    guessId,
    isCorrect,
    guessedAt = new Date(),
  }: {
    userId: number;
    gameType: string;
    targetId: number;
    targetVariantId?: number | null;
    guessId: number;
    isCorrect: boolean;
    guessedAt?: Date;
  },
  db: Db,
) {
  const normalizedVariantId = normalizeVariantId(targetVariantId);

  let round = await db.gameRound.findFirst({
    where: {
      userId,
      gameType,
      targetId,
      targetVariantId: normalizedVariantId,
      status: RoundStatuses.inProgress,
    },
    orderBy: { startedAt: "desc" },
  });

  if (!round) {
    const patchVersion = await fetchLatestPatchVersion(db);
    round = await db.gameRound.create({
      data: {
        userId,
        gameType,
        targetId,
        targetVariantId: normalizedVariantId,
        patchVersion,
      },
    });
  }

  const guessNumber = round.guessCount + 1;

  await db.gameGuess.create({
    data: {
      gameRoundId: round.id,
      guessNumber,
      guessId,
      guessedAt,
      isCorrect,
    },
  });

  const updateData: {
    guessCount: number;
    status?: string;
    endedAt?: Date;
  } = {
    guessCount: guessNumber,
  };

  if (isCorrect) {
    updateData.status = RoundStatuses.solved;
    updateData.endedAt = guessedAt;
  }

  const updatedRound = await db.gameRound.update({
    where: { id: round.id },
    data: updateData,
  });

  return {
    gameRound: updatedRound,
    guessNumber,
  };
}

// The guess count of the player's latest round for a target, whether it is over or not.
export async function getRoundGuessCount({
  userId,
  gameType,
  targetId,
  targetVariantId = null,
}: {
  userId: number;
  gameType: string;
  targetId: number;
  targetVariantId?: number | null;
}): Promise<number> {
  const round = await prisma.gameRound.findFirst({
    where: { userId, gameType, targetId, targetVariantId },
    orderBy: { id: "desc" },
    select: { guessCount: true },
  });
  return round?.guessCount ?? 0;
}

export async function markCurrentRoundAsGaveUp(
  {
    userId,
    gameType,
    endedAt = new Date(),
  }: {
    userId: number;
    gameType: string;
    endedAt?: Date;
  },
  db: Db = prisma,
) {
  const latestRound = await db.gameRound.findFirst({
    where: {
      userId,
      gameType,
      status: RoundStatuses.inProgress,
    },
    orderBy: { startedAt: "desc" },
  });

  if (!latestRound) {
    return null;
  }

  return db.gameRound.update({
    where: { id: latestRound.id },
    data: {
      status: RoundStatuses.gaveUp,
      endedAt,
    },
  });
}

export async function markAbandonedRounds({
  now = new Date(),
  thresholdHours = 24 * 30, // Default to 30 days
}: { now?: Date; thresholdHours?: number } = {}) {
  const cutoff = new Date(now.getTime() - thresholdHours * 60 * 60 * 1000);

  return prisma.gameRound.updateMany({
    where: {
      status: RoundStatuses.inProgress,
      updatedAt: { lt: cutoff },
    },
    data: {
      status: RoundStatuses.abandoned,
      endedAt: now,
    },
  });
}

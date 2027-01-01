import type { users } from "../generated/prisma";
import redisCache from "../cache/cache";
import { logger } from "../configs/logger";
import * as gameTracking from "../models/v2/gameTracking";
import type { Db } from "../models/v2/prismaClient";
import * as userV2 from "../models/v2/user";
import { GameError } from "./errors";
import type { GameMode, NextTarget, Progress } from "./modes/types";
import { pickRandom } from "./random";
import { forgetPlayer } from "./responseCache";

type Completion = {
  next: NextTarget;
  isNewlySolved: boolean;
  isPrestige: boolean;
};

async function planCompletion(
  progress: Progress,
  userId: number,
  solvedId: number,
): Promise<Completion> {
  const allIds = await progress.allIds();
  const solved = await progress.solvedIds(userId);
  const others = allIds.filter((id) => id !== solvedId);
  const unsolved = others.filter((id) => !solved.includes(id));
  const isPrestige = unsolved.length === 0;
  // A prestige reopens every target, but the one just solved can't come next:
  // a late duplicate of this guess would solve it again.
  const pool = isPrestige ? others : unsolved;
  const nextId = pickRandom(pool.length > 0 ? pool : allIds);
  if (nextId === undefined) {
    throw new Error("No unsolved target available");
  }
  return {
    next: await progress.prepareTarget(nextId),
    isNewlySolved: !solved.includes(solvedId),
    isPrestige,
  };
}

async function completeRound(
  progress: Progress,
  userId: number,
  solvedId: number,
  guessCount: number,
  { next, isNewlySolved, isPrestige }: Completion,
  db: Db,
): Promise<void> {
  if (isPrestige) {
    await progress.clearSolved(userId, db);
  } else if (isNewlySolved) {
    await progress.markSolved(userId, solvedId, guessCount, db);
  }
  await userV2.updateById(
    userId,
    {
      ...next.update,
      score: { increment: 1 },
      ...(isPrestige ? { prestige: { increment: 1 } } : {}),
    },
    db,
  );
  await gameTracking.startRound(
    {
      userId,
      gameType: progress.gameType,
      targetId: next.targetId,
      targetVariantId: next.targetVariantId,
    },
    db,
  );
}

export async function submitGuess<Feedback extends object>(
  mode: GameMode<Feedback>,
  user: users,
  guess: string,
) {
  const { progress } = mode;
  const evaluate = await mode.loadRound(user);
  if (!evaluate) throw new GameError("Token is invalid");
  const result = await evaluate(guess);
  if (!result) throw new GameError(mode.unknownGuessMessage);

  const { isCorrect, targetId, targetVariantId, guessId, solvedId } = result;
  const feedback = result.feedback();
  const completion = isCorrect
    ? await planCompletion(progress, user.id, solvedId)
    : null;

  const round = {
    userId: user.id,
    gameType: progress.gameType,
    targetId,
    targetVariantId,
  };
  const countKey = progress.countKey(user.id);
  const countedGuesses = await userV2.withLockedUser(
    user.id,
    async (db, lockedUser) => {
      // Another request can have ended this round since `user` was read.
      if (progress.currentTarget(lockedUser) !== progress.currentTarget(user)) {
        return null;
      }
      await redisCache.increment(countKey);
      await gameTracking.recordGuess({ ...round, guessId, isCorrect }, db);
      const guessCount = await redisCache.getGuessCount(countKey);
      if (completion) {
        await completeRound(
          progress,
          user.id,
          solvedId,
          guessCount,
          completion,
          db,
        );
        await redisCache.delete(countKey);
      }
      return guessCount;
    },
  );
  logger.debug(
    {
      game: progress.gameType,
      userId: user.id,
      guess,
      guessId,
      targetId,
      targetVariantId,
      ...result.log,
      correct: isCorrect,
    },
    "Guess evaluated",
  );

  if (isCorrect) forgetPlayer(user.token);
  return {
    status: "success" as const,
    correctGuess: isCorrect,
    ...feedback,
    guessCount:
      countedGuesses ?? (await gameTracking.getRoundGuessCount(round)),
  };
}

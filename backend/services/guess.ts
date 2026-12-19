import type { users } from "../generated/prisma";
import redisCache from "../cache/cache";
import { logger } from "../configs/logger";
import * as gameTracking from "../models/v2/gameTracking";
import * as userV2 from "../models/v2/user";
import { GameError } from "./errors";
import type { GameMode, Progress } from "./modes/types";
import { pickRandom } from "./random";
import { forgetPlayer } from "./responseCache";

async function completeRound(
  progress: Progress,
  user: users,
  solvedId: number,
  guessCount: number,
): Promise<void> {
  const allIds = await progress.allIds();
  let solved = await progress.solvedIds(user.id);
  if (!solved.includes(solvedId)) {
    await progress.markSolved(user.id, solvedId, guessCount);
    solved.push(solvedId);
  }
  await redisCache.delete(progress.countKey(user.id));

  let prestige = user.prestige;
  if (solved.length >= allIds.length) {
    await progress.clearSolved(user.id);
    solved = [];
    prestige += 1;
  }

  const nextId = pickRandom(allIds.filter((id) => !solved.includes(id)));
  if (nextId === undefined) {
    throw new Error("No unsolved target available");
  }
  const next = await progress.prepareTarget(nextId);
  await userV2.updateById(user.id, {
    ...next.update,
    prestige,
    score: { increment: 1 },
  });
  await gameTracking.startRound({
    userId: user.id,
    gameType: progress.gameType,
    targetId: next.targetId,
    targetVariantId: next.targetVariantId,
  });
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

  const countKey = progress.countKey(user.id);
  await redisCache.increment(countKey);
  const { isCorrect, targetId, targetVariantId, guessId } = result;
  await gameTracking.recordGuess({
    userId: user.id,
    gameType: progress.gameType,
    targetId,
    targetVariantId,
    guessId,
    isCorrect,
  });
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

  const feedback = result.feedback();
  const guessCount = await redisCache.getGuessCount(countKey);
  if (isCorrect) {
    await completeRound(progress, user, result.solvedId, guessCount);
    forgetPlayer(user.token);
  }
  return {
    status: "success" as const,
    correctGuess: isCorrect,
    ...feedback,
    guessCount,
  };
}

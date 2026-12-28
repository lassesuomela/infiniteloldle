import type { users } from "../generated/prisma";
import redisCache from "../cache/cache";
import * as gameTracking from "../models/v2/gameTracking";
import * as userV2 from "../models/v2/user";
import type { NextTarget, Progress } from "./modes/types";
import { pickRandom } from "./random";

async function pickNextTarget(
  progress: Progress,
  user: users,
): Promise<NextTarget> {
  const allIds = await progress.allIds();
  const solved = await progress.solvedIds(user.id);
  const unsolved = allIds.filter((id) => !solved.includes(id));
  const id = pickRandom(unsolved);
  if (id === undefined) {
    throw new Error("No unsolved target left");
  }
  const next = await progress.prepareTarget(id);
  const isCurrent = Object.entries(next.update).every(
    ([field, value]) => user[field as keyof users] === value,
  );
  const otherId = pickRandom(unsolved.filter((other) => other !== id));
  return isCurrent && otherId !== undefined
    ? progress.prepareTarget(otherId)
    : next;
}

export async function rerollTarget(
  progress: Progress,
  user: users,
): Promise<void> {
  const next = await pickNextTarget(progress, user);

  await gameTracking.markCurrentRoundAsGaveUp({
    userId: user.id,
    gameType: progress.gameType,
  });
  await userV2.updateById(user.id, next.update);
  await gameTracking.startRound({
    userId: user.id,
    gameType: progress.gameType,
    targetId: next.targetId,
    targetVariantId: next.targetVariantId,
  });
  await redisCache.delete(progress.countKey(user.id));
}

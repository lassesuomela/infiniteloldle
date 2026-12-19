import type { users } from "../generated/prisma";
import redisCache from "../cache/cache";
import * as gameTracking from "../models/v2/gameTracking";
import * as userV2 from "../models/v2/user";
import type { Progress } from "./modes/types";
import { pickRandom } from "./random";

export async function rerollTarget(
  progress: Progress,
  user: users,
): Promise<void> {
  const allIds = await progress.allIds();
  const solved = await progress.solvedIds(user.id);
  const nextId = pickRandom(allIds.filter((id) => !solved.includes(id)));
  if (nextId === undefined) {
    throw new Error("No unsolved target left");
  }
  const next = await progress.prepareTarget(nextId);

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

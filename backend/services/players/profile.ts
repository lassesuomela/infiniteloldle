import * as userV2 from "../../models/v2/user";
import { newPlayerHelp } from "./newPlayer";
import { playerCacheKey, remember } from "../responseCache";

async function loadPlayer(token: string) {
  const user = await userV2.findByToken(token);
  if (!user) return null;
  const { nickname, timestamp, prestige, score, country } = user;
  const rank =
    score > 0 ? (await userV2.countDistinctScoresAbove(score)) + 1 : "n/a";
  return {
    nickname,
    timestamp,
    prestige,
    score,
    country,
    user_rank: rank,
    newPlayerHelp: newPlayerHelp(user),
  };
}

// Resolves to null for an unknown token.
export const getProfile = (token: string) =>
  remember(playerCacheKey(token), 30, () => loadPlayer(token));

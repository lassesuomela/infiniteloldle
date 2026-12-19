import * as userV2 from "../models/v2/user";
import { remember } from "./responseCache";

export const getScoreboard = () =>
  remember("/scoreboard", 30, async () => {
    const [scores, registered, players] = await Promise.all([
      userV2.findTopByScore(10),
      userV2.count(),
      userV2.countPlayers(),
    ]);
    return { scores, registered_count: registered, player_count: players };
  });

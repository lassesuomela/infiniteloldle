import * as statsRepo from "../../models/v2/stats";
import * as userV2 from "../../models/v2/user";
import { remember } from "../responseCache";
import { userDeltas } from "./userDeltas";

async function loadPlayerStats() {
  const [
    top,
    todaysTop,
    countries,
    today,
    yesterday,
    distribution,
    registered,
    players,
  ] = await Promise.all([
    statsRepo.findTopScores(50),
    statsRepo.findTodaysTopScores(50),
    statsRepo.findTopCountries(20),
    statsRepo.countSignups(0),
    statsRepo.countSignups(1),
    statsRepo.findScoreDistribution(),
    userV2.count(),
    userV2.countPlayers(),
  ]);
  return {
    register_count: registered,
    player_count: players,
    player_stats: top.toReversed(),
    todays_players: todaysTop.toReversed(),
    todays_player_count: today,
    yesterdays_player_count: yesterday,
    top_countries: countries.filter((row) => row.Country !== null),
    // The first range is the players without a score, which the graph leaves out.
    score_count_graph: distribution.slice(1),
  };
}

async function loadStats() {
  const [activity, totals, catalog, playerStats] = await Promise.all([
    statsRepo.findLatestActivity(30),
    statsRepo.findLatestTotals(31),
    statsRepo.countCatalog(),
    loadPlayerStats(),
  ]);
  const latest = activity[0];
  if (!latest) {
    throw new Error("No statistics data found");
  }
  return {
    ...playerStats,
    stats: activity,
    dau: latest.dau,
    mau: activity.reduce((sum, day) => sum + day.dau, 0),
    user_data: userDeltas(totals),
    item_count: catalog.items,
    champion_count: catalog.champions,
    old_item_count: catalog.oldItems,
    global_skin_count: catalog.skins,
  };
}

export const getStats = () => remember("/stats", 30, loadStats);

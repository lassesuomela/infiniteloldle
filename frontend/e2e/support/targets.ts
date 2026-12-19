import { findUserByToken, querySql } from "./db";

export type ChampionTargetMode = "champion" | "splash" | "ability";

function targetSql(mode: ChampionTargetMode, id: number): string {
  switch (mode) {
    case "champion":
      return `SELECT name FROM champions WHERE id = ${id}`;
    case "splash":
      return `SELECT c.name FROM skins s JOIN champions c ON c.id = s.championId WHERE s.id = ${id}`;
    case "ability":
      return `SELECT c.name FROM abilities a JOIN champions c ON c.id = a.championId WHERE a.id = ${id}`;
  }
}

export function currentTargetName(
  token: string,
  mode: ChampionTargetMode,
): string {
  const user = findUserByToken(token);
  if (user === null) {
    throw new Error("no user row for this token");
  }
  const id = {
    champion: user.currentChampion,
    splash: user.currentSplashSkinId,
    ability: user.currentAbilityId,
  }[mode];
  if (id === null || !Number.isInteger(id)) {
    throw new Error(`user ${user.id} has no current ${mode} target`);
  }
  const name = querySql(targetSql(mode, id))[0]?.[0];
  if (name === undefined || name === "NULL") {
    throw new Error(
      `the current ${mode} target ${id} of user ${user.id} has no champion name`,
    );
  }
  return name;
}

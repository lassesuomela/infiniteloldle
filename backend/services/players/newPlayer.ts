import { newPlayerClues } from "../../configs/clues";
import { readHelpTestStart } from "../../configs/newPlayerHelp";
import type { users } from "../../generated/prisma";

type Player = Pick<users, "id" | "score" | "prestige" | "timestamp">;

// Half of the new players, so they can be compared with the other half.
export const isInHelpedGroup = (userId: number): boolean => userId % 2 === 0;

// Sign-up dates are stored as M/D/YYYY.
const signedUpOn = (timestamp: string): string => {
  const [month = "", day = "", year = ""] = timestamp.split("/");
  return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
};

// Until their first solve in any mode.
export function getsHelp({ id, score, prestige, timestamp }: Player): boolean {
  const start = readHelpTestStart(process.env);
  return (
    start !== null &&
    signedUpOn(timestamp) >= start &&
    score === 0 &&
    prestige === 0 &&
    isInHelpedGroup(id)
  );
}

export const newPlayerHelp = (player: Player) =>
  getsHelp(player) ? { clues: newPlayerClues } : null;

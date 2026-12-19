import type { abilities } from "../../generated/prisma";

// Indexed by Date#getDay, Sunday first, so the clue changes from day to day.
const KEY_BY_WEEKDAY = ["E", "Q", "W", "E", "R", "Q", "W"] as const;

export const abilityOfDay = (
  list: readonly abilities[],
  date: Date,
): abilities => {
  const key = KEY_BY_WEEKDAY[date.getDay()];
  const chosen = list.find((ability) => ability.key === key) ?? list[0];
  if (!chosen) {
    throw new Error("No ability");
  }
  return chosen;
};

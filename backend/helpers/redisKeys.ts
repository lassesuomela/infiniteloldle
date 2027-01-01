/**
 * Redis key generation utilities for guess count tracking
 * Centralizes key generation logic for easier maintenance
 */

type UserId = string | number;

const generateGuessCountKey = (userId: UserId, gameType: string): string => {
  return `userId:${userId}:${gameType}:guessCount`;
};

export const GuessCountKeys = {
  champion: (userId: UserId) => generateGuessCountKey(userId, "champion"),
  splash: (userId: UserId) => generateGuessCountKey(userId, "splash"),
  item: (userId: UserId) => generateGuessCountKey(userId, "item"),
  oldItem: (userId: UserId) => generateGuessCountKey(userId, "oldItem"),
  ability: (userId: UserId) => generateGuessCountKey(userId, "ability"),
};

export const VersusKeys = {
  room: (code: string) => `versus:room:${code}`,
  rooms: "versus:rooms",
  stats: "versus:stats",
};

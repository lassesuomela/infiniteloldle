/**
 * Redis key generation utilities for guess count tracking
 * Centralizes key generation logic for easier maintenance
 */

const generateGuessCountKey = (
  userId: string | number,
  gameType: string,
): string => {
  return `userId:${userId}:${gameType}:guessCount`;
};

export const GuessCountKeys = {
  champion: (userId: string | number) =>
    generateGuessCountKey(userId, "champion"),
  splash: (userId: string | number) => generateGuessCountKey(userId, "splash"),
  item: (userId: string | number) => generateGuessCountKey(userId, "item"),
  oldItem: (userId: string | number) =>
    generateGuessCountKey(userId, "oldItem"),
  ability: (userId: string | number) =>
    generateGuessCountKey(userId, "ability"),
};

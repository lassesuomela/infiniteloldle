export const pickRandom = <T>(list: readonly T[]): T | undefined =>
  list[Math.floor(Math.random() * list.length)];

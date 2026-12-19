import type { champions } from "../../generated/prisma";
import { GetPartialSimilarites } from "../../helpers/compare";

const required = (champion: champions, field: keyof champions): string => {
  const value = champion[field];
  if (typeof value !== "string") {
    throw new Error(`Missing ${field}`);
  }
  return value;
};

const compareYears = (guessed: string, correct: string): "=" | ">" | "<" => {
  if (guessed === correct) return "=";
  return correct > guessed ? ">" : "<";
};

export const describeChampion = (champion: champions) => ({
  guessedChampion: champion.name,
  championKey: champion.championKey,
  resource: champion.resource,
  gender: champion.gender,
  position: champion.position,
  rangeType: champion.rangeType,
  region: champion.region,
  releaseYear: champion.released,
  genre: champion.genre,
  damageType: champion.damageType,
});

export const compareChampions = (guessed: champions, correct: champions) => {
  const partial = (field: keyof champions) =>
    GetPartialSimilarites(required(guessed, field), required(correct, field));
  return {
    sameResource: guessed.resource === correct.resource,
    sameGender: guessed.gender === correct.gender,
    sameReleaseYear: compareYears(
      guessed.released ?? "",
      correct.released ?? "",
    ),
    samePosition: partial("position"),
    sameRangeType: partial("rangeType"),
    sameRegion: partial("region"),
    sameGenre: partial("genre"),
    sameDamageType: partial("damageType"),
  };
};

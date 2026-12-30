const MALE = 1;
const FEMALE = 2;
const OTHER = 3;

const MALE_WORDS = new Set(["he", "him", "his"]);
const FEMALE_WORDS = new Set(["she", "her", "hers"]);

type Pronouns = { male: number; female: number };

const countPronouns = (html: string): Pronouns => {
  const words =
    html
      .replace(/<[^>]*>/g, " ")
      .toLowerCase()
      .match(/\p{L}+/gu) ?? [];
  return {
    male: words.filter((word) => MALE_WORDS.has(word)).length,
    female: words.filter((word) => FEMALE_WORDS.has(word)).length,
  };
};

const maleShare = ({ male, female }: Pronouns): number | null =>
  male + female === 0 ? null : male / (male + female);

/**
 * Riot publishes no gender, so it is read from the pronouns in the biography.
 * The long text often tells of other people, so when the two disagree the
 * short one decides.
 */
export function genderFromBiography(biography: {
  full: string;
  short: string;
}): number {
  const full = countPronouns(biography.full);
  const short = countPronouns(biography.short);
  const fullShare = maleShare(full);
  const shortShare = maleShare(short);

  const shortDecides =
    fullShare !== null &&
    shortShare !== null &&
    Math.abs(shortShare - fullShare) > 0.1;
  const male = shortDecides ? short.male : short.male + full.male;
  const female = shortDecides ? short.female : short.female + full.female;

  if (male > female) return MALE;
  if (female > male) return FEMALE;
  return OTHER;
}

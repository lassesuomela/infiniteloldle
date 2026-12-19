export type ResultMatch = boolean | "partial" | "=" | "<" | ">";

const classNames = {
  true: "correct",
  "=": "correct",
  false: "incorrect",
  partial: "partial",
  "<": "incorrect-less",
  ">": "incorrect-greater",
} as const;

export const resultClass = (
  match: ResultMatch,
  isColorBlindMode: boolean,
): string => (isColorBlindMode ? "cb-" : "") + classNames[`${match}`];

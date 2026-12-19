import { z } from "zod";

const guess = z
  .string({
    error: (issue) =>
      issue.input === undefined
        ? "Guess is required"
        : "Guess must be a string",
  })
  .min(1, "Guess is required")
  .max(100, "Guess is too long");

export const guessBodySchema = z.object(
  { guess },
  "Request body must be a JSON object",
);

export type GuessBody = z.infer<typeof guessBodySchema>;

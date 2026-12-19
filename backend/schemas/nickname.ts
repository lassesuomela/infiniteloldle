import { z } from "zod";

const MAX_LENGTH = 30;
const NOT_A_STRING = "Nickname must be a string";
const NOT_AN_OBJECT = "Request body must be a JSON object";

// The second trim covers a cut that ends on a space.
const tidy = (nickname: string): string =>
  nickname.trim().substring(0, MAX_LENGTH).trimEnd();

export const createUserBodySchema = z.object(
  {
    nickname: z
      .string(NOT_A_STRING)
      .meta({ description: "Trimmed and cut to 30 characters" })
      .optional()
      .transform((nickname) => tidy(nickname ?? "") || undefined),
  },
  NOT_AN_OBJECT,
);

export const changeNicknameBodySchema = z.object(
  {
    nickname: z
      .string({
        error: (issue) =>
          issue.input === undefined ? "Nickname is required" : NOT_A_STRING,
      })
      .meta({ description: "Trimmed and cut to 30 characters" })
      .transform(tidy)
      .refine((nickname) => nickname.length > 0, "Nickname is required"),
  },
  NOT_AN_OBJECT,
);

export type CreateUserBody = z.infer<typeof createUserBodySchema>;
export type ChangeNicknameBody = z.infer<typeof changeNicknameBodySchema>;

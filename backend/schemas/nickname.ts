import { z } from "zod";

const MAX_LENGTH = 30;
const NOT_A_STRING = "Nickname must be a string";
const NOT_AN_OBJECT = "Request body must be a JSON object";

export const createUserBodySchema = z.object(
  {
    nickname: z
      .string(NOT_A_STRING)
      .optional()
      .transform((nickname) => {
        if (!nickname) return undefined;
        // Over-long names are cut but not trimmed, as before validation moved here.
        return nickname.length > MAX_LENGTH
          ? nickname.substring(0, MAX_LENGTH)
          : nickname.trim();
      }),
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
      .min(1, "Nickname is required")
      .transform((nickname) => nickname.substring(0, MAX_LENGTH)),
  },
  NOT_AN_OBJECT,
);

export type CreateUserBody = z.infer<typeof createUserBodySchema>;
export type ChangeNicknameBody = z.infer<typeof changeNicknameBodySchema>;

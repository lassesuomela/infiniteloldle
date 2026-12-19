import type { z } from "zod";
import { guessBodySchema } from "../../schemas/guess";
import {
  changeNicknameBodySchema,
  createUserBodySchema,
} from "../../schemas/nickname";

const firstMessage = (schema: z.ZodType, input: unknown): string | undefined =>
  schema.safeParse(input).error?.issues[0]?.message;

const NON_STRINGS = [1, true, null, ["Ahri"], { name: "Ahri" }];

describe("guessBodySchema", () => {
  it("accepts a guess and drops unknown keys", () => {
    expect(guessBodySchema.parse({ guess: "Ahri", extra: 1 })).toEqual({
      guess: "Ahri",
    });
  });

  it.each([{}, { guess: "" }])("requires a guess in %j", (input) => {
    expect(firstMessage(guessBodySchema, input)).toBe("Guess is required");
  });

  it.each(NON_STRINGS)("rejects the guess %j", (guess) => {
    expect(firstMessage(guessBodySchema, { guess })).toBe(
      "Guess must be a string",
    );
  });

  it("accepts a guess of 100 characters and rejects 101", () => {
    expect(guessBodySchema.safeParse({ guess: "a".repeat(100) }).success).toBe(
      true,
    );
    expect(firstMessage(guessBodySchema, { guess: "a".repeat(101) })).toBe(
      "Guess is too long",
    );
  });

  it("rejects a body that is not an object", () => {
    expect(firstMessage(guessBodySchema, ["Ahri"])).toBe(
      "Request body must be a JSON object",
    );
  });
});

describe("changeNicknameBodySchema", () => {
  it.each([{}, { nickname: "" }])("requires a nickname in %j", (input) => {
    expect(firstMessage(changeNicknameBodySchema, input)).toBe(
      "Nickname is required",
    );
  });

  it.each(NON_STRINGS)("rejects the nickname %j", (nickname) => {
    expect(firstMessage(changeNicknameBodySchema, { nickname })).toBe(
      "Nickname must be a string",
    );
  });

  it.each([
    ["  Teemo  ", "Teemo"],
    ["  " + "N".repeat(40), "N".repeat(30)],
    ["N".repeat(29) + " Teemo", "N".repeat(29)],
  ])("turns %j into %j", (nickname, expected) => {
    expect(changeNicknameBodySchema.parse({ nickname })).toEqual({
      nickname: expected,
    });
  });

  it("requires a nickname that is more than whitespace", () => {
    expect(firstMessage(changeNicknameBodySchema, { nickname: " \t\n " })).toBe(
      "Nickname is required",
    );
  });
});

describe("createUserBodySchema", () => {
  it.each([{}, { nickname: "" }, { nickname: "   " }])(
    "leaves the nickname unset for %j",
    (body) => {
      expect(createUserBodySchema.parse(body).nickname).toBeUndefined();
    },
  );

  it.each(NON_STRINGS)("rejects the nickname %j", (nickname) => {
    expect(firstMessage(createUserBodySchema, { nickname })).toBe(
      "Nickname must be a string",
    );
  });

  it.each([
    ["  Teemo  ", "Teemo"],
    ["  " + "N".repeat(40), "N".repeat(30)],
    ["N".repeat(29) + " Teemo", "N".repeat(29)],
  ])("turns %j into %j", (nickname, expected) => {
    expect(createUserBodySchema.parse({ nickname })).toEqual({
      nickname: expected,
    });
  });
});

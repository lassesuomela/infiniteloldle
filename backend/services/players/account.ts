import * as userV2 from "../../models/v2/user";
import { GameError } from "../errors";

const assertFound = ({ count }: { count: number }): void => {
  if (count === 0) {
    throw new GameError("No user was found with that token");
  }
};

export const changeNickname = async (token: string, nickname: string) => {
  assertFound(await userV2.updateByToken(token, { nickname }));
};

// null, not undefined: Prisma would leave the old country in place.
export const changeCountry = async (
  token: string,
  country: string | undefined,
) => {
  assertFound(await userV2.updateByToken(token, { country: country ?? null }));
};

export const deleteAccount = async (token: string) => {
  assertFound(await userV2.deleteByToken(token));
};

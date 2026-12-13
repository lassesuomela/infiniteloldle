import type { NextFunction, Request, Response } from "express";
import type { users } from "../../generated/prisma";
import { authUser, getAuthUser } from "../../middleware/authUser";
import * as userV2 from "../../models/v2/user";

jest.mock("../../models/v2/user");

const mockedUser = jest.mocked(userV2);

interface FakeRequest {
  token?: string;
  user?: users;
}

interface FakeResponse {
  status: jest.Mock;
  json: jest.Mock;
}

const TOKEN = "token-abcdefghij";
const TOKEN_INVALID = { status: "error", message: "Token is invalid" };

const user = (overrides: Partial<users> = {}): users => ({
  id: 7,
  nickname: "Anonymous",
  token: TOKEN,
  currentChampion: 1,
  timestamp: "1700000000",
  prestige: 0,
  score: 3,
  country: null,
  currentItemId: 3001,
  currentOldItemId: 12,
  currentSplashSkinId: 40,
  currentAbilityId: 5,
  ...overrides,
});

const fakeResponse = (): FakeResponse => {
  const res: FakeResponse = { status: jest.fn(), json: jest.fn() };
  res.status.mockReturnValue(res);
  return res;
};

const runAuthUser = (
  req: FakeRequest,
  res: FakeResponse,
  next: jest.Mock,
): Promise<void> =>
  authUser(
    req as unknown as Request,
    res as unknown as Response,
    next as unknown as NextFunction,
  );

beforeEach(() => {
  jest.resetAllMocks();
});

describe("authUser", () => {
  it("authUser attaches the user found for req.token and calls next once", async () => {
    const found = user();
    mockedUser.findByToken.mockResolvedValue(found);
    const req: FakeRequest = { token: TOKEN };
    const res = fakeResponse();
    const next = jest.fn();

    await runAuthUser(req, res, next);

    expect(mockedUser.findByToken).toHaveBeenCalledTimes(1);
    expect(mockedUser.findByToken).toHaveBeenCalledWith(TOKEN);
    expect(req.user).toEqual(found);
    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith();
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });

  it("authUser answers 401 Token is invalid without calling next when no user matches the token", async () => {
    mockedUser.findByToken.mockResolvedValue(null);
    const req: FakeRequest = { token: TOKEN };
    const res = fakeResponse();
    const next = jest.fn();

    await runAuthUser(req, res, next);

    expect(mockedUser.findByToken).toHaveBeenCalledWith(TOKEN);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(TOKEN_INVALID);
    expect(next).not.toHaveBeenCalled();
    expect(req.user).toBeUndefined();
  });

  it("authUser answers 401 Token is invalid without a lookup when req.token is missing", async () => {
    const req: FakeRequest = {};
    const res = fakeResponse();
    const next = jest.fn();

    await runAuthUser(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(TOKEN_INVALID);
    expect(mockedUser.findByToken).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
    expect(req.user).toBeUndefined();
  });

  it("authUser rejects with the lookup error without responding or calling next", async () => {
    mockedUser.findByToken.mockRejectedValue(new Error("db down"));
    const req: FakeRequest = { token: TOKEN };
    const res = fakeResponse();
    const next = jest.fn();

    await expect(runAuthUser(req, res, next)).rejects.toThrow("db down");

    expect(mockedUser.findByToken).toHaveBeenCalledWith(TOKEN);
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
    expect(req.user).toBeUndefined();
  });
});

describe("getAuthUser", () => {
  it("getAuthUser returns req.user when the middleware attached it", () => {
    const attached = user();
    const req: FakeRequest = { token: TOKEN, user: attached };

    expect(getAuthUser(req as unknown as Request)).toBe(attached);
  });

  it("getAuthUser throws when req.user is missing", () => {
    const req: FakeRequest = { token: TOKEN };

    expect(() => getAuthUser(req as unknown as Request)).toThrow();
  });
});

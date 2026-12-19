import type { ResultSetHeader, RowDataPacket } from "mysql2";
import request from "supertest";
import type { users } from "../../generated/prisma";
import app from "../../app";
import * as championModel from "../../models/championModel";
import * as itemModel from "../../models/itemModel";
import * as oldItemModel from "../../models/oldItemModel";
import * as userModel from "../../models/userModel";
import * as ability from "../../models/v2/ability";
import * as championV2 from "../../models/v2/champion";
import * as itemV2 from "../../models/v2/item";
import * as oldItemV2 from "../../models/v2/oldItem";
import * as skin from "../../models/v2/skin";
import * as userV2 from "../../models/v2/user";

jest.mock("../../models/championModel");
jest.mock("../../models/itemModel");
jest.mock("../../models/oldItemModel");
jest.mock("../../models/userModel");
jest.mock("../../models/v2/ability");
jest.mock("../../models/v2/champion");
jest.mock("../../models/v2/item");
jest.mock("../../models/v2/oldItem");
jest.mock("../../models/v2/skin");
jest.mock("../../models/v2/user");

const mockedUser = jest.mocked(userV2);
const mockedUserModel = jest.mocked(userModel);
const mockedChampionModel = jest.mocked(championModel);

const AUTH = "Bearer token-abcdefghij";
const GUESS_ROUTES = ["guess", "splash", "item", "oldItem", "ability"];
const INVALID_GUESSES: [string, object | undefined, string][] = [
  ["no body", undefined, "Guess is required"],
  ["an empty guess", { guess: "" }, "Guess is required"],
  ["a number", { guess: 1 }, "Guess must be a string"],
  ["an object", { guess: { name: "x" } }, "Guess must be a string"],
  ["an array", { guess: ["Ahri"] }, "Guess must be a string"],
  ["null", { guess: null }, "Guess must be a string"],
];

const answerIds = (rows: object[]) => (cb: unknown) => {
  (cb as (err: null, rows: RowDataPacket[]) => void)(
    null,
    rows as RowDataPacket[],
  );
  return undefined as never;
};

const postUser = (body?: object) => {
  const req = request(app).post("/api/user");
  return body ? req.send(body) : req;
};

const NON_STRING_NICKNAMES: [string, unknown][] = [
  ["an object", { nickname: "x", score: 999999, prestige: 99 }],
  ["an array", ["Teemo"]],
  ["an array longer than 30", Array.from({ length: 31 }, () => "x")],
  ["a number", 1],
  ["a boolean", true],
  ["null", null],
];

const putNickname = (body?: object) => {
  const req = request(app).put("/api/user/nickname").set("Authorization", AUTH);
  return body ? req.send(body) : req;
};

beforeEach(() => {
  jest.resetAllMocks();
  mockedUser.findByToken.mockResolvedValue({ id: 7 } as users);
});

describe.each(GUESS_ROUTES)("POST /api/%s", (route) => {
  it.each(INVALID_GUESSES)(
    "answers 400 without a lookup for %s",
    async (_label, body, message) => {
      const req = request(app)
        .post("/api/" + route)
        .set("Authorization", AUTH);
      const res = await (body ? req.send(body) : req);

      expect(res.status).toBe(400);
      expect(res.body).toEqual({ status: "error", message });
      expect(jest.mocked(championV2).findByName).not.toHaveBeenCalled();
      expect(jest.mocked(championV2).findById).not.toHaveBeenCalled();
      expect(jest.mocked(itemV2).findByName).not.toHaveBeenCalled();
      expect(jest.mocked(oldItemV2).findByName).not.toHaveBeenCalled();
      expect(jest.mocked(skin).findById).not.toHaveBeenCalled();
      expect(jest.mocked(ability).findById).not.toHaveBeenCalled();
    },
  );

  it("answers 401 for an unknown token before looking at the body", async () => {
    mockedUser.findByToken.mockResolvedValue(null);

    const res = await request(app)
      .post("/api/" + route)
      .set("Authorization", AUTH);

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ status: "error", message: "Token is invalid" });
  });
});

describe("PUT /api/user/nickname", () => {
  beforeEach(() => {
    mockedUserModel.changeNickname.mockImplementation((_data, cb) => {
      cb(null, { affectedRows: 1 } as ResultSetHeader, []);
      return undefined as never;
    });
  });

  it.each<[string, object | undefined, string]>([
    ["no body", undefined, "Nickname is required"],
    ["an empty nickname", { nickname: "" }, "Nickname is required"],
    ["only spaces", { nickname: "   " }, "Nickname is required"],
    ...NON_STRING_NICKNAMES.map(
      ([label, nickname]): [string, object, string] => [
        label,
        { nickname },
        "Nickname must be a string",
      ],
    ),
  ])("answers 400 without a query for %s", async (_label, body, message) => {
    const res = await putNickname(body);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ status: "error", message });
    expect(mockedUserModel.changeNickname).not.toHaveBeenCalled();
  });

  it("stores a long nickname trimmed and cut to 30 characters", async () => {
    const res = await putNickname({ nickname: "  " + "N".repeat(40) });

    expect(res.body).toEqual({
      status: "success",
      message: "Nickname updated",
    });
    expect(mockedUserModel.changeNickname).toHaveBeenCalledWith(
      { nickname: "N".repeat(30), token: "token-abcdefghij" },
      expect.any(Function),
    );
  });
});

describe("POST /api/user", () => {
  beforeEach(() => {
    mockedChampionModel.getAllIds.mockImplementation(answerIds([{ id: 1 }]));
    jest
      .mocked(itemModel)
      .getAllIds.mockImplementation(answerIds([{ itemId: 3001 }]));
    jest
      .mocked(oldItemModel)
      .getAllIds.mockImplementation(answerIds([{ id: 12 }]));
    jest.mocked(skin).findByChampionId.mockResolvedValue([{ id: 40 } as never]);
    jest.mocked(ability).findAllIds.mockResolvedValue([5]);
  });

  const createdNickname = (): unknown =>
    mockedUser.create.mock.calls[0]?.[0].nickname;

  it.each(NON_STRING_NICKNAMES)(
    "answers 400 without a query for %s",
    async (_label, nickname) => {
      const res = await postUser({ nickname });

      expect(res.status).toBe(400);
      expect(res.body).toEqual({
        status: "error",
        message: "Nickname must be a string",
      });
      expect(mockedChampionModel.getAllIds).not.toHaveBeenCalled();
      expect(mockedUser.create).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["no body", undefined],
    ["an empty body", {}],
    ["an empty nickname", { nickname: "" }],
    ["a nickname of only spaces", { nickname: "   " }],
  ])("gives a default nickname for %s", async (_label, body) => {
    const res = await postUser(body);

    expect(res.body.status).toBe("success");
    expect(createdNickname()).toMatch(/^Teemo#/);
  });

  it("trims and cuts a long nickname to 30 characters", async () => {
    await postUser({ nickname: "  " + "N".repeat(40) });

    expect(createdNickname()).toBe("N".repeat(30));
  });
});

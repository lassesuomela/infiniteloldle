// The picture of a round may not say which answer it shows, in the body or the headers.
import { promises as fsp } from "fs";
import path from "path";
import request from "supertest";
import app from "../../app";
import * as ability from "../../models/v2/ability";
import * as item from "../../models/v2/item";
import * as oldItem from "../../models/v2/oldItem";
import * as skin from "../../models/v2/skin";
import * as userV2 from "../../models/v2/user";
import { championFixture, userFixture } from "../helpers/fixtures";

jest.mock("../../models/v2/ability");
jest.mock("../../models/v2/item");
jest.mock("../../models/v2/oldItem");
jest.mock("../../models/v2/skin");
jest.mock("../../models/v2/user");

const champion = championFixture({
  name: "Secret Champion",
  championKey: "SecretKey",
});

const PICTURE = "picture bytes";
let filesRead: string[] = [];

beforeAll(() => {
  jest.mocked(userV2).findByToken.mockResolvedValue(userFixture());
  jest.mocked(item).findByItemId.mockResolvedValue({
    id: 1,
    itemId: 987654,
    name: "Secret Item",
  });
  jest.mocked(oldItem).findById.mockResolvedValue({
    id: 12,
    name: "Secret Item",
    old_item_key: "Secret_Item",
  });
  jest
    .mocked(skin)
    .findById.mockResolvedValue({ id: 40, key: "7", champion } as never);
  jest.mocked(ability).findById.mockResolvedValue({
    id: 5,
    key: "Q",
    name: "Secret Ability",
    champion,
  } as never);
  jest.spyOn(fsp, "readFile").mockImplementation((async (file: string) => {
    filesRead.push(path.relative(path.resolve(__dirname, "../.."), file));
    return Buffer.from(PICTURE);
  }) as never);
});

beforeEach(() => {
  filesRead = [];
});

it.each([
  ["/item", "items/987654.webp"],
  ["/oldItem", "old_items/Secret_Item.webp"],
  ["/splash", "images/champions/splash/SecretKey_7.webp"],
  ["/ability", "images/champions/abilities/SecretKey_Q.webp"],
])("GET %s sends the picture without naming it", async (route, file) => {
  const res = await request(app)
    .get(`/api${route}`)
    .set("Authorization", "Bearer round-picture-token");

  expect(res.body).toEqual({
    status: "success",
    result: Buffer.from(PICTURE).toString("base64"),
  });
  expect(filesRead).toEqual([file]);
  expect(res.text + JSON.stringify(res.headers)).not.toMatch(/987654|Secret/);
});

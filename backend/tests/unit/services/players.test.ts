import * as cache from "../../../middleware/cache";
import * as ability from "../../../models/v2/ability";
import * as champion from "../../../models/v2/champion";
import * as item from "../../../models/v2/item";
import * as oldItem from "../../../models/v2/oldItem";
import * as skin from "../../../models/v2/skin";
import * as userV2 from "../../../models/v2/user";
import { GameError } from "../../../services/errors";
import {
  changeCountry,
  changeNickname,
  deleteAccount,
} from "../../../services/players/account";
import { createPlayer } from "../../../services/players/createPlayer";
import { getProfile } from "../../../services/players/profile";
import { userFixture } from "../../helpers/fixtures";

jest.mock("../../../middleware/cache");
jest.mock("../../../models/v2/ability");
jest.mock("../../../models/v2/champion");
jest.mock("../../../models/v2/item");
jest.mock("../../../models/v2/oldItem");
jest.mock("../../../models/v2/skin");
jest.mock("../../../models/v2/user");

const users = jest.mocked(userV2);
const champions = jest.mocked(champion);
const items = jest.mocked(item);
const oldItems = jest.mocked(oldItem);
const abilities = jest.mocked(ability);
const nodeCache = jest.mocked(cache);

beforeEach(() => {
  jest.resetAllMocks();
  champions.findAllIds.mockResolvedValue([1]);
  items.findAllItemIds.mockResolvedValue([3001]);
  oldItems.findAllIds.mockResolvedValue([12]);
  abilities.findAllIds.mockResolvedValue([5]);
  jest.mocked(skin).findByChampionId.mockResolvedValue([{ id: 40 } as never]);
});

describe("createPlayer", () => {
  it("creates the user and returns its token", async () => {
    const token = await createPlayer("Teemo", "FI");

    expect(token).toHaveLength(64);
    expect(users.create).toHaveBeenCalledWith({
      token,
      nickname: "Teemo",
      country: "FI",
      timestamp: new Date().toLocaleDateString("en"),
      currentChampion: 1,
      currentItemId: 3001,
      currentOldItemId: 12,
      currentSplashSkinId: 40,
      currentAbilityId: 5,
    });
  });

  it("gives a default nickname", async () => {
    await createPlayer(undefined, undefined);

    expect(users.create.mock.calls[0]?.[0].nickname).toMatch(/^Teemo#/);
  });

  it.each([
    ["champion", () => champions.findAllIds.mockResolvedValue([])],
    ["item", () => items.findAllItemIds.mockResolvedValue([])],
    ["old item", () => oldItems.findAllIds.mockResolvedValue([])],
  ])("creates nobody without any %s", async (what, empty) => {
    empty();

    await expect(createPlayer("a", "FI")).rejects.toThrow(
      `No ${what} to give a new player`,
    );
    expect(users.create).not.toHaveBeenCalled();
  });

  it("creates the user without an ability when there are none", async () => {
    abilities.findAllIds.mockResolvedValue([]);

    await createPlayer("a", "FI");

    expect(users.create.mock.calls[0]?.[0].currentAbilityId).toBeUndefined();
  });
});

describe("getProfile", () => {
  it("ranks a player with a score and caches it for 30 seconds", async () => {
    users.findByToken.mockResolvedValue(userFixture({ score: 12 }));
    users.countDistinctScoresAbove.mockResolvedValue(3);

    const profile = await getProfile("abc");

    expect(profile.value).toEqual({
      nickname: "Anonymous",
      timestamp: "1/1/2026",
      prestige: 0,
      score: 12,
      country: null,
      user_rank: 4,
      newPlayerHelp: null,
    });
    expect(nodeCache.changeTTL).toHaveBeenCalledWith("/user:abc", 30);
  });

  it("answers n/a without a score", async () => {
    users.findByToken.mockResolvedValue(userFixture({ score: 0 }));

    expect((await getProfile("abc")).value?.user_rank).toBe("n/a");
    expect(users.countDistinctScoresAbove).not.toHaveBeenCalled();
  });

  it("does not cache an unknown token", async () => {
    users.findByToken.mockResolvedValue(null);

    expect((await getProfile("abc")).value).toBeNull();
    expect(nodeCache.saveCache).not.toHaveBeenCalled();
  });
});

describe("account", () => {
  it.each([
    ["changeNickname", () => changeNickname("t", "x"), users.updateByToken],
    ["changeCountry", () => changeCountry("t", "FI"), users.updateByToken],
    ["deleteAccount", () => deleteAccount("t"), users.deleteByToken],
  ])("%s reports an unknown token", async (_, act, repo) => {
    repo.mockResolvedValue({ count: 0 });

    await expect(act()).rejects.toThrow(
      new GameError("No user was found with that token"),
    );
  });

  it("clears the country when the request has none", async () => {
    users.updateByToken.mockResolvedValue({ count: 1 });

    await changeCountry("t", undefined);

    expect(users.updateByToken).toHaveBeenCalledWith("t", { country: null });
  });
});

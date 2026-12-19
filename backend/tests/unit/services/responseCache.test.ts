import { setCacheHeaders } from "../../../controllers/cacheHeaders";
import * as cache from "../../../middleware/cache";
import * as champion from "../../../models/v2/champion";
import * as item from "../../../models/v2/item";
import * as oldItem from "../../../models/v2/oldItem";
import {
  listChampions,
  listItems,
  listOldItems,
} from "../../../services/catalog";
import { remember } from "../../../services/responseCache";

jest.mock("../../../middleware/cache");
jest.mock("../../../models/v2/champion");
jest.mock("../../../models/v2/item");
jest.mock("../../../models/v2/oldItem");

const nodeCache = jest.mocked(cache);

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(champion).findAllNamesAndKeys.mockResolvedValue([]);
  jest.mocked(item).findAllNames.mockResolvedValue([]);
  jest.mocked(oldItem).findAllNames.mockResolvedValue([]);
});

describe("remember", () => {
  it("answers a cached value with its expiry without loading", async () => {
    nodeCache.checkCache.mockReturnValue(true);
    nodeCache.getCache.mockReturnValue("cached");
    nodeCache.getTtl.mockReturnValue(123);
    const load = jest.fn();

    await expect(remember("key", 30, load)).resolves.toEqual({
      value: "cached",
      hit: true,
      expiresAt: 123,
    });
    expect(load).not.toHaveBeenCalled();
  });

  it.each([
    ["/champions", 86400, listChampions],
    ["/items", 86400, listItems],
    ["/oldItems", 21600, listOldItems],
  ])("keeps %s for %i seconds", async (key, seconds, list) => {
    await list();

    expect(nodeCache.changeTTL).toHaveBeenCalledWith(key, seconds);
  });
});

describe("setCacheHeaders", () => {
  const expiresAt = Date.UTC(2026, 0, 1);
  const headers = (
    ...args: Parameters<typeof setCacheHeaders> extends [unknown, ...infer Rest]
      ? Rest
      : never
  ) => {
    const set = jest.fn();
    setCacheHeaders({ set } as never, ...args);
    return set.mock.calls;
  };

  it("sends the expiry of a hit when asked to", () => {
    expect(
      headers({ value: 1, hit: true, expiresAt }, { remaining: true }),
    ).toEqual([
      ["X-CACHE", "HIT"],
      ["X-CACHE-REMAINING", "2026-01-01T00:00:00.000Z"],
    ]);
    expect(headers({ value: 1, hit: true, expiresAt })).toEqual([
      ["X-CACHE", "HIT"],
    ]);
  });

  it("marks a miss only when asked to", () => {
    expect(headers({ value: 1, hit: false }, { miss: true })).toEqual([
      ["X-CACHE", "MISS"],
    ]);
    expect(headers({ value: 1, hit: false })).toEqual([]);
  });
});

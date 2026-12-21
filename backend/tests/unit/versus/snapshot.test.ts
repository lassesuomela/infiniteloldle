import cache from "../../../cache/cache";
import { logger } from "../../../configs/logger";
import { loadContent, loadTarget } from "../../../services/versus/content";
import {
  advance,
  answerName,
  createHarness,
  errorCode,
  fakeContent,
  fakePrepare,
  fakeTarget,
  lobby,
  playing,
  user,
  type Harness,
} from "../../helpers/versus";

jest.mock("../../../services/versus/content");

let h: Harness;
let restarted: Harness;

const written = () => new Promise((resolve) => setImmediate(resolve));
const key = (code: string) => `versus:room:${code}`;

beforeEach(async () => {
  jest.resetAllMocks();
  await cache.flush();
  jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate"] });
  let n = 0;
  jest.mocked(loadContent).mockImplementation(async () => fakeContent(++n));
  jest
    .mocked(loadTarget)
    .mockImplementation(async (_mode, ref) => fakeTarget(ref));
  h = createHarness();
  restarted = createHarness();
});

afterEach(() => {
  h.engine.close();
  restarted.engine.close();
  jest.useRealTimers();
});

async function restart() {
  await written();
  h.engine.close();
  await restarted.engine.restore();
  await written();
}

describe("saving rooms", () => {
  it("stores a room with a TTL and lists it", async () => {
    const code = lobby(h, 2);
    await written();

    await expect(cache.redis.smembers("versus:rooms")).resolves.toEqual([code]);
    await expect(cache.redis.ttl(key(code))).resolves.toBeGreaterThan(1700);
  });

  it("is not rewritten by a wrong guess", async () => {
    await playing(h, 2);
    await written();
    const set = jest.spyOn(cache, "set");

    await h.engine.guess(1, "Ahri");

    expect(set).not.toHaveBeenCalled();
    set.mockRestore();
  });

  it("is removed with the room", async () => {
    const code = lobby(h, 1);
    await written();

    h.engine.leave(1);
    await written();

    await expect(cache.redis.exists(key(code))).resolves.toBe(0);
    await expect(cache.redis.smembers("versus:rooms")).resolves.toEqual([]);
  });
});

describe("room modifiers", () => {
  const modifiers = {
    monochrome: true,
    flipped: true,
    simpleResource: true,
    blur: "blocky",
  } as const;
  const picture = { monochrome: true, flipped: true, blur: "blocky" };

  it("go into the pictures of a round", async () => {
    const prepare = jest.fn(fakePrepare);
    h.engine.close();
    h = createHarness(prepare);

    await playing(h, 2, modifiers);

    expect(prepare).toHaveBeenCalledWith(expect.anything(), picture);
  });

  it("go into a picture made again after a restart", async () => {
    const code = await playing(h, 2, modifiers);
    await restart();
    const prepare = jest.fn(fakePrepare);
    restarted.engine.close();
    restarted = createHarness(prepare);
    await restarted.engine.restore();
    await written();

    restarted.engine.join(user(1), code);
    restarted.engine.join(user(2), code);
    await advance(0);

    expect(prepare).toHaveBeenCalledWith(expect.anything(), picture);
    expect(restarted.view(1).settings).toMatchObject(modifiers);
  });

  it("go into the feedback of each guess", async () => {
    const evaluate = jest.fn(async () => null);
    jest.mocked(loadContent).mockImplementation(async () => {
      const content = fakeContent(1);
      return { ...content, target: { ...content.target, evaluate } };
    });
    await playing(h, 2, modifiers);

    await h.engine.guess(1, "Ahri").catch(() => undefined);

    expect(evaluate).toHaveBeenCalledWith("Ahri", { simpleResource: true });
  });
});

describe("after a restart", () => {
  const speed = { scoring: "speed", timeLimitSec: 60 } as const;

  it("waits for players and then finishes the round on time", async () => {
    const code = await playing(h, 2, speed);
    await h.engine.guess(1, answerName(1));
    await advance(10_000);
    await restart();
    await advance(5000);

    restarted.engine.join(user(1), code);
    expect(restarted.view(1).pause?.waitingFor.map((w) => w.playerId)).toEqual([
      2,
    ]);
    restarted.engine.join(user(2), code);

    expect(restarted.view(2)).toMatchObject({
      phase: "in_round",
      pause: null,
      players: [{ score: 100 }, { score: 0 }],
    });
    await advance(0);
    expect(restarted.assets.map((a) => a.userId)).toContain(2);
    await advance(60_000);
    expect(restarted.view(2).phase).toBe("round_end");
  });

  it("does not spend anyone's pauses", async () => {
    const code = await playing(h, 3);
    await restart();
    for (const id of [1, 2, 3]) restarted.engine.join(user(id), code);

    for (let n = 0; n < 2; n++) {
      restarted.engine.disconnect(3);
      expect(restarted.view(1).pause).not.toBeNull();
      restarted.engine.join(user(3), code);
    }
  });

  it("never sends an older state version than before", async () => {
    const code = lobby(h, 2);
    for (let n = 0; n < 5; n++) h.engine.chat(1, "hi");
    const before = h.view(1).version;
    await advance(1000);
    await restart();

    restarted.engine.join(user(1), code);

    expect(restarted.view(1).version).toBeGreaterThan(before);
  });

  it("restores a lobby", async () => {
    const code = lobby(h, 2);
    await restart();

    restarted.engine.join(user(2), code);

    expect(restarted.view(2).players.map((p) => p.status)).toEqual([
      "disconnected",
      "connected",
    ]);
  });

  it("drops a room nobody returns to", async () => {
    const code = await playing(h, 2);
    await restart();

    await advance(30_000);
    await advance(30_000);
    await written();

    expect(errorCode(() => restarted.engine.join(user(1), code))).toBe(
      "ROOM_NOT_FOUND",
    );
    await expect(cache.redis.exists(key(code))).resolves.toBe(0);
  });

  it("cleans up index entries it can't use", async () => {
    await cache.redis.sadd("versus:rooms", "GONE0000", "BAD00000", "OLD00000");
    await cache.redis.set(key("BAD00000"), "not a room");
    await cache.redis.set(
      key("OLD00000"),
      JSON.stringify({ format: 0, code: "OLD00000", players: [] }),
    );

    await restarted.engine.restore();
    await written();

    await expect(cache.redis.smembers("versus:rooms")).resolves.toEqual([]);
    expect(errorCode(() => restarted.engine.join(user(1), "OLD00000"))).toBe(
      "ROOM_NOT_FOUND",
    );
  });

  it("drops a room saved before the modifiers existed", async () => {
    const code = lobby(h, 2);
    await written();
    const stored = JSON.parse((await cache.redis.get(key(code))) ?? "{}");
    await cache.redis.set(key(code), JSON.stringify({ ...stored, format: 1 }));

    await restarted.engine.restore();
    await written();

    expect(errorCode(() => restarted.engine.join(user(1), code))).toBe(
      "ROOM_NOT_FOUND",
    );
    await expect(cache.redis.exists(key(code))).resolves.toBe(0);
  });

  it("starts empty when Redis fails", async () => {
    const error = jest
      .spyOn(logger, "error")
      .mockImplementation(() => undefined);
    const smembers = jest
      .spyOn(cache.redis, "smembers")
      .mockRejectedValueOnce(new Error("down"));

    await expect(restarted.engine.restore()).resolves.toBeUndefined();

    expect(error).toHaveBeenCalled();
    smembers.mockRestore();
    error.mockRestore();
  });
});

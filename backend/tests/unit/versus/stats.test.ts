import cache from "../../../cache/cache";
import { logger } from "../../../configs/logger";
import { VersusKeys } from "../../../helpers/redisKeys";
import {
  createVersusStatsRecorder,
  type Gauges,
} from "../../../services/versus/stats";

const HOUR = 3_600_000;
const start = new Date("2026-12-21T13:20:00.000Z");
const nothing = { connections: 0, players: 0, rooms: 0, playing: 0 };
const noPeak = { value: 0, at: null };

let now: Gauges;
const recorder = () => createVersusStatsRecorder(() => now);
const busy = (values: Partial<Gauges>) => ({ ...nothing, ...values });

beforeEach(async () => {
  jest.useFakeTimers({ now: start });
  now = nothing;
  await cache.flush();
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

const later = (ms: number) => jest.setSystemTime(Date.now() + ms);

describe("versus statistics history", () => {
  it("is all zeros, one entry an hour for 7 days, before anything happened", async () => {
    const { peaks, hourly } = await recorder().history();

    expect(peaks).toEqual({
      connections: noPeak,
      players: noPeak,
      rooms: noPeak,
      playing: noPeak,
    });
    expect(hourly).toHaveLength(168);
    expect(hourly[0]?.hour).toBe("2026-12-14T14:00:00.000Z");
    expect(hourly.at(-1)).toEqual({
      hour: "2026-12-21T13:00:00.000Z",
      ...nothing,
      roomsCreated: 0,
      gamesStarted: 0,
      refused: 0,
    });
  });

  it("keeps the highest value of the hour, before and after writing", async () => {
    const stats = recorder();
    now = busy({ connections: 5, players: 4, rooms: 2, playing: 1 });
    stats.sample();
    now = busy({ connections: 3, rooms: 1 });
    stats.sample();

    const expected = { connections: 5, players: 4, rooms: 2, playing: 1 };
    expect((await stats.history()).hourly.at(-1)).toMatchObject(expected);
    await stats.flush();
    expect((await stats.history()).hourly.at(-1)).toMatchObject(expected);
  });

  it("keeps the all-time peak and when it was first reached", async () => {
    const stats = recorder();
    now = busy({ rooms: 7 });
    stats.sample();
    await stats.flush();
    later(HOUR);
    stats.sample();
    now = busy({ rooms: 2 });
    stats.sample();
    await stats.flush();

    const { peaks, hourly } = await stats.history();

    expect(peaks.rooms).toEqual({ value: 7, at: "2026-12-21T13:20:00.000Z" });
    expect(peaks.players).toEqual(noPeak);
    expect(hourly.slice(-2).map((entry) => entry.rooms)).toEqual([7, 7]);
  });

  it("adds up the counters of an hour", async () => {
    const stats = recorder();
    stats.count("roomsCreated");
    stats.count("roomsCreated");
    stats.count("refused");
    await stats.flush();
    stats.count("roomsCreated");
    stats.count("gamesStarted");

    expect((await stats.history()).hourly.at(-1)).toMatchObject({
      roomsCreated: 3,
      gamesStarted: 1,
      refused: 1,
    });
  });

  it("carries on after a restart", async () => {
    const before = recorder();
    now = busy({ connections: 9 });
    before.sample();
    before.count("roomsCreated");
    await before.flush();

    const after = recorder();
    now = busy({ connections: 2 });
    after.sample();
    after.count("roomsCreated");
    await after.flush();
    const { peaks, hourly } = await recorder().history();

    expect(peaks.connections.value).toBe(9);
    expect(hourly.at(-1)).toMatchObject({ connections: 9, roomsCreated: 2 });
  });

  it("drops hours older than 7 days but keeps the peak", async () => {
    const stats = recorder();
    now = busy({ players: 30 });
    stats.sample();
    await stats.flush();
    later(168 * HOUR);
    now = busy({ players: 1 });
    stats.sample();
    await stats.flush();

    const { peaks, hourly } = await stats.history();

    expect(peaks.players.value).toBe(30);
    expect(Math.max(...hourly.map((entry) => entry.players))).toBe(1);
    const stored = await cache.get(VersusKeys.stats);
    expect(JSON.stringify(stored)).not.toContain("2026-12-21T13:00");
  });

  it.each(["not json", { format: 0 }, { format: 1, peaks: [], hours: "?" }])(
    "starts over from the unreadable value %p",
    async (value) => {
      await cache.set(VersusKeys.stats, value);
      const stats = recorder();

      expect((await stats.history()).peaks.rooms).toEqual(noPeak);
      now = busy({ rooms: 3 });
      stats.sample();
      await stats.flush();
      expect((await recorder().history()).peaks.rooms.value).toBe(3);
    },
  );

  it("writes only when something changed", async () => {
    const stats = recorder();
    const write = jest.spyOn(cache.redis, "set");

    stats.sample();
    await stats.flush();
    expect(write).not.toHaveBeenCalled();

    now = busy({ rooms: 1 });
    stats.sample();
    await stats.flush();
    stats.sample();
    await stats.flush();
    expect(write).toHaveBeenCalledTimes(1);
  });

  it("samples and writes on its interval, and writes the rest when stopped", async () => {
    const stats = recorder();
    now = busy({ rooms: 4 });
    stats.start(10_000);

    await jest.advanceTimersByTimeAsync(10_000);
    expect((await recorder().history()).peaks.rooms.value).toBe(4);

    stats.count("gamesStarted");
    await stats.stop();
    expect((await recorder().history()).hourly.at(-1)?.gamesStarted).toBe(1);
    expect(jest.getTimerCount()).toBe(0);
  });
});

describe("when Redis fails", () => {
  const stored = async () => {
    const { peaks, hourly } = await recorder().history();
    return {
      peak: peaks.connections.value,
      created: hourly.at(-1)?.roomsCreated,
    };
  };

  // A stored peak of 9, and one more room and a lower value waiting to be written.
  async function withStoredHistory() {
    const stats = recorder();
    now = busy({ connections: 9 });
    stats.sample();
    stats.count("roomsCreated");
    await stats.flush();
    now = busy({ connections: 2 });
    stats.sample();
    stats.count("roomsCreated");
    return stats;
  }

  it.each(["get", "set"] as const)(
    "keeps the history and what is waiting when %s fails",
    async (command) => {
      const stats = await withStoredHistory();
      jest.spyOn(cache.redis, command).mockRejectedValueOnce(new Error("down"));

      await stats.flush().catch(() => undefined);
      expect(await stored()).toEqual({ peak: 9, created: 1 });

      await stats.flush();
      expect(await stored()).toEqual({ peak: 9, created: 2 });
    },
  );

  it("fails the read rather than showing an empty history", async () => {
    jest.spyOn(cache.redis, "get").mockRejectedValueOnce(new Error("down"));

    await expect(recorder().history()).rejects.toThrow("down");
  });

  it("logs a failed last write instead of failing the shutdown", async () => {
    const error = jest.spyOn(logger, "error").mockImplementation(() => {});
    const stats = await withStoredHistory();
    jest.spyOn(cache.redis, "set").mockRejectedValueOnce(new Error("down"));

    await expect(stats.stop()).resolves.toBeUndefined();
    expect(error).toHaveBeenCalled();
  });
});

describe("reading while a write is under way", () => {
  it("still includes what is being written", async () => {
    const stats = recorder();
    stats.count("roomsCreated");

    const writing = stats.flush();
    const { hourly } = await stats.history();
    await writing;

    expect(hourly.at(-1)?.roomsCreated).toBe(1);
  });
});

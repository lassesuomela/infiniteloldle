import { z } from "zod";
import cache from "../../cache/cache";
import { logger } from "../../configs/logger";
import { SOCKET_LIMITS } from "../../configs/versus";
import { VersusKeys } from "../../helpers/redisKeys";
import { RULES } from "./room";

const HOUR_MS = 3_600_000;
const HISTORY_HOURS = 7 * 24;
// The all-time peaks are in the same value, so it has to outlive quiet spells.
const TTL_SECONDS = 365 * 24 * 3600;
// A stored value in another format is overwritten, so bumping this resets the peaks.
const FORMAT = 1;

const GAUGES = ["connections", "players", "rooms", "playing"] as const;
const COUNTERS = ["roomsCreated", "gamesStarted", "refused"] as const;

type Gauge = (typeof GAUGES)[number];
export type Gauges = Record<Gauge, number>;
export type Counter = (typeof COUNTERS)[number];
export type Peak = { value: number; at: string | null };
type HourValues = Gauges & Record<Counter, number>;
export type HourStats = { hour: string } & HourValues;
export type VersusHistory = {
  peaks: Record<Gauge, Peak>;
  hourly: HourStats[];
};

const count = z.int().nonnegative();
const peak = z.object({ value: count, at: z.string() }).optional();
const stored = z.object({
  format: z.literal(FORMAT),
  peaks: z.object({
    connections: peak,
    players: peak,
    rooms: peak,
    playing: peak,
  }),
  hours: z.record(
    z.string(),
    z.object({
      connections: count,
      players: count,
      rooms: count,
      playing: count,
      roomsCreated: count,
      gamesStarted: count,
      refused: count,
    }),
  ),
});
type Data = Omit<z.infer<typeof stored>, "format">;

const emptyData = (): Data => ({ peaks: {}, hours: {} });

const emptyHour = (): HourValues => ({
  connections: 0,
  players: 0,
  rooms: 0,
  playing: 0,
  roomsCreated: 0,
  gamesStarted: 0,
  refused: 0,
});

const hourStart = (time: number): number =>
  Math.floor(time / HOUR_MS) * HOUR_MS;

async function load(): Promise<Data> {
  const parsed = stored.safeParse(await cache.getOrThrow(VersusKeys.stats));
  if (!parsed.success) return emptyData();
  const { peaks, hours } = parsed.data;
  return { peaks, hours };
}

// Gauges take the higher value and counters add up. On a tie the earlier peak stays.
function merge(older: Data, newer: Data): Data {
  const peaks = { ...older.peaks };
  for (const gauge of GAUGES) {
    const candidate = newer.peaks[gauge];
    if (candidate && candidate.value > (peaks[gauge]?.value ?? 0)) {
      peaks[gauge] = candidate;
    }
  }
  const hours = { ...older.hours };
  for (const [hour, added] of Object.entries(newer.hours)) {
    const values = { ...emptyHour(), ...hours[hour] };
    for (const gauge of GAUGES) {
      values[gauge] = Math.max(values[gauge], added[gauge]);
    }
    for (const counter of COUNTERS) values[counter] += added[counter];
    hours[hour] = values;
  }
  return { peaks, hours };
}

const oldestHour = (now: number): number =>
  hourStart(now) - (HISTORY_HOURS - 1) * HOUR_MS;

function prune({ peaks, hours }: Data, now: number): Data {
  const oldest = oldestHour(now);
  const kept = Object.entries(hours).filter(
    ([hour]) => Date.parse(hour) >= oldest,
  );
  return { peaks, hours: Object.fromEntries(kept) };
}

/**
 * Keeps the peaks and hourly history of the versus server. Values are collected
 * in memory and merged into Redis by `flush()`, so they survive a restart.
 *
 * `gauges` reads the current numbers. Call `sample()` whenever one of them can
 * have gone up.
 */
export function createVersusStatsRecorder(gauges: () => Gauges) {
  let pending = emptyData();
  let queue: Promise<unknown> = Promise.resolve();
  let timer: NodeJS.Timeout | null = null;

  const currentHour = (): HourValues =>
    (pending.hours[new Date(hourStart(Date.now())).toISOString()] ??=
      emptyHour());

  function sample(): void {
    const values = gauges();
    if (GAUGES.every((gauge) => values[gauge] === 0)) return;
    const hour = currentHour();
    const at = new Date().toISOString();
    for (const gauge of GAUGES) {
      const value = values[gauge];
      hour[gauge] = Math.max(hour[gauge], value);
      if (value > (pending.peaks[gauge]?.value ?? 0)) {
        pending.peaks[gauge] = { value, at };
      }
    }
  }

  // One at a time: overlapping writes would drop one of them, and a read during a
  // write would miss what is being written.
  function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = queue.then(task);
    queue = result.catch(() => undefined);
    return result;
  }

  async function write(): Promise<void> {
    if (Object.keys(pending.hours).length === 0) return;
    const batch = pending;
    pending = emptyData();
    try {
      const before = await load();
      const after = prune(merge(before, batch), Date.now());
      if (JSON.stringify(after) === JSON.stringify(before)) return;
      await cache.setOrThrow(
        VersusKeys.stats,
        { format: FORMAT, ...after },
        TTL_SECONDS,
      );
    } catch (err) {
      // Kept for the next try.
      pending = merge(batch, pending);
      throw err;
    }
  }

  const flush = (): Promise<void> => enqueue(write);

  const flushAndLog = (): Promise<void> =>
    flush().catch((err: unknown) => {
      logger.error({ err }, "Failed to store versus statistics");
    });

  return {
    sample,
    flush,

    count(counter: Counter): void {
      currentHour()[counter] += 1;
    },

    /** The last 7 days, oldest hour first and zero-filled, and the all-time peaks. */
    async history(): Promise<VersusHistory> {
      const { peaks, hours } = await enqueue(async () =>
        merge(await load(), pending),
      );
      const oldest = oldestHour(Date.now());
      const peakOf = (gauge: Gauge): Peak =>
        peaks[gauge] ?? { value: 0, at: null };
      return {
        peaks: {
          connections: peakOf("connections"),
          players: peakOf("players"),
          rooms: peakOf("rooms"),
          playing: peakOf("playing"),
        },
        hourly: Array.from({ length: HISTORY_HOURS }, (_, index) => {
          const hour = new Date(oldest + index * HOUR_MS).toISOString();
          return { hour, ...emptyHour(), ...hours[hour] };
        }),
      };
    },

    start(intervalMs: number): void {
      timer = setInterval(() => {
        sample();
        void flushAndLog();
      }, intervalMs);
      timer.unref();
    },

    async stop(): Promise<void> {
      if (timer) clearInterval(timer);
      timer = null;
      await flushAndLog();
    },
  };
}

export type LiveStats = Gauges & { lobbies: number; finished: number };
type StatsSource = {
  live: () => LiveStats;
  history: () => Promise<VersusHistory>;
};

const idle: LiveStats = {
  connections: 0,
  players: 0,
  rooms: 0,
  playing: 0,
  lobbies: 0,
  finished: 0,
};

// The running socket server. Without one, only the stored history can be read.
let source: StatsSource | null = null;

export function setVersusStatsSource(next: StatsSource | null): void {
  source = next;
}

/** The numbers right now, the server's limits, the all-time peaks and the last 7 days. */
export async function getVersusStats() {
  const history = source
    ? source.history()
    : createVersusStatsRecorder(() => idle).history();
  return {
    live: source?.live() ?? idle,
    limits: {
      rooms: RULES.maxRooms,
      connections: SOCKET_LIMITS.maxConnections,
    },
    ...(await history),
  };
}

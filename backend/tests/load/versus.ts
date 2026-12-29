/**
 * Load test for versus mode: fills rooms with bots that play full games over the
 * real websocket protocol. See docs/agents/testing.md for how to run it.
 */
import { execFile, spawn } from "node:child_process";
import { createDecipheriv } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { connect, createServer, type Socket as TcpSocket } from "node:net";
import path from "node:path";
import { monitorEventLoopDelay } from "node:perf_hooks";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";
import { parseArgs, promisify } from "node:util";
import pLimit from "p-limit";
import { io, type Socket } from "socket.io-client";
import { z } from "zod";
import { VersusKeys } from "../../helpers/redisKeys";
import { applyUpdate } from "../helpers/versusClient";
import { STAGES } from "../../services/versus/assets";
import { stageMs } from "../../services/versus/reveal";
import {
  VERSUS_MODES,
  type ClientToServerEvents,
  type ServerToClientEvents,
  type VersusAck,
  type VersusMode,
  type VersusRequests,
  type VersusRoomView,
  type VersusRoundAsset,
  type VersusRoundStage,
  type VersusSettings,
} from "../../types/versus";

// A guess at what players choose. A game plays one mode, drawn by weight.
const DEFAULT_MODES = "splash:35,ability:25,champion:18,item:13,oldItem:9";

const USAGE = `npm run load:versus -- [options]

  --url <origin>       API to load, loopback only     (http://127.0.0.1:8082)
  --rooms <n>          rooms open at the same time    (25)
  --players <n|a-b>    players per room, 2 to 12      (2-8)
  --ramp <sec>         time to open all the rooms     (10)
  --duration <sec>     time to hold them after that   (45)
  --rounds <n>         rounds per game, 1 to 10       (1)
  --time-limit <sec>   30, 60, 90, 120 or 180         (30)
  --modes <a:n,b:n>    modes and how popular each is  (${DEFAULT_MODES})
  --modifiers <share>  games with monochrome, and with flipped  (0.25)
  --slow <share>       players on a slow connection   (0)
  --slow-kbit <n>      its speed, with 300 ms of delay  (1600)
  --drops <share>      chance per round that a player drops out for a moment  (0)
  --restart <sec>      restart the API this long after the ramp  (never)
  --together           all rooms start their first game at the same moment
  --redis <container>  where bots look up answers     (loldle-agent-redis)
  --api <container>    whose CPU and memory to show   (loldle-agent-api)
  --seed <n>           same seed, same room sizes     (random)
  --max-p95 <ms>       fail above this p95 latency    (250)
`;

const ACK_TIMEOUT_MS = 10_000;
const USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36";
const REPORT_MS = 5000;
const MAX_ERROR_SHARE = 0.01;
const ROUND_LOAD = "round load";
const SLOW = " (slow line)";
// Rendering 24 picture stages is slow by nature, and the result screen hides it.
const MAX_ROUND_LOAD_MS = 2000;
// Above this the bots are what is slow, not the server.
const MAX_BOT_DELAY_MS = 50;
// The server runs its rounds on the wall clock, so a jump breaks them.
const MAX_CLOCK_JUMP_MS = 250;
const MIN_CLOCK_STEP_MS = 20;
const REPORT_DIR = path.join(__dirname, "../../load-reports");
// Losing a race against another player or the clock is part of the game.
const EXPECTED_ERRORS = new Set([
  "ROUND_OVER",
  "ALREADY_SOLVED",
  "PAUSED",
  "CLOCK_STEPPED_BACK",
]);
const SLOW_DELAY_MS = 150;
const SHARP = STAGES - 1;
// The backoff of the real client, see useVersusSocket.ts.
const backoffMs = (failures: number): number =>
  Math.min(3000 * 2 ** failures, 15_000) * between(0.5, 1);

const fraction = z.coerce.number().min(0).max(1);
const optionsSchema = z.object({
  url: z
    .url()
    // It creates users and floods the server, so it never leaves the machine.
    .refine(
      (url) =>
        ["127.0.0.1", "localhost", "[::1]"].includes(new URL(url).hostname),
      "Only a loopback address can be load tested",
    )
    .transform((url) => new URL(url).origin),
  rooms: z.coerce.number().int().min(1).max(5000),
  players: z
    .string()
    .regex(/^([2-9]|1[0-2])(-([2-9]|1[0-2]))?$/)
    .transform((value) => {
      const [min = 2, max = min] = value.split("-").map(Number);
      return { min, max };
    })
    .refine(({ min, max }) => min <= max),
  ramp: z.coerce.number().min(0),
  duration: z.coerce.number().min(1),
  rounds: z.coerce.number().int().min(1).max(10),
  "time-limit": z.coerce
    .number()
    .pipe(z.literal([30, 60, 90, 120, 180] as const)),
  modes: z
    .string()
    .transform((value) =>
      value.split(",").map((entry) => {
        const [mode, weight = "1"] = entry.split(":");
        return { mode, weight: Number(weight) };
      }),
    )
    .pipe(
      z
        .array(
          z.object({
            mode: z.enum(VERSUS_MODES),
            weight: z.number().positive(),
          }),
        )
        .min(1),
    ),
  modifiers: fraction,
  slow: fraction,
  "slow-kbit": z.coerce.number().positive(),
  drops: fraction,
  restart: z.coerce.number().min(0).optional(),
  together: z.boolean(),
  redis: z.string().regex(/^[\w.-]+$/),
  api: z.string().regex(/^[\w.-]+$/),
  seed: z.coerce.number().int().min(0).max(0xffffffff),
  "max-p95": z.coerce.number().positive(),
});
type Options = z.infer<typeof optionsSchema>;

function readOptions(): Options {
  const text = (value: string) => ({ type: "string", default: value }) as const;
  const { values } = parseArgs({
    options: {
      url: text("http://127.0.0.1:8082"),
      rooms: text("25"),
      players: text("2-8"),
      ramp: text("10"),
      duration: text("45"),
      rounds: text("1"),
      "time-limit": text("30"),
      modes: text(DEFAULT_MODES),
      modifiers: text("0.25"),
      slow: text("0"),
      "slow-kbit": text("1600"),
      drops: text("0"),
      restart: { type: "string" },
      together: { type: "boolean", default: false },
      redis: text("loldle-agent-redis"),
      api: text("loldle-agent-api"),
      seed: text(String(Math.floor(Math.random() * 1e6))),
      "max-p95": text("250"),
      help: { type: "boolean", default: false },
    },
  });
  if (values.help) {
    console.log(USAGE);
    process.exit(0);
  }
  const parsed = optionsSchema.safeParse(values);
  if (!parsed.success) {
    console.error(`${z.prettifyError(parsed.error)}\n\n${USAGE}`);
    process.exit(2);
  }
  return parsed.data;
}

const between = (min: number, max: number): number =>
  min + Math.random() * (max - min);
const pick = <T>(items: T[]): T | undefined =>
  items[Math.floor(Math.random() * items.length)];
// mulberry32: Math.random can't be seeded.
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}
const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

// ---------------------------------------------------------------- measuring

const samples = new Map<string, number[]>();
const errors = new Map<string, number>();
const totals = {
  requests: 0,
  unexpected: 0,
  dropped: 0,
  plannedDrops: 0,
  bytes: 0,
  // Of `bytes`, the room snapshots.
  stateBytes: 0,
  rounds: 0,
  games: 0,
  brokenGames: 0,
  neverBack: 0,
};

function measure(name: string, ms: number): void {
  const list = samples.get(name);
  if (list) list.push(ms);
  else samples.set(name, [ms]);
}

function countError(where: string, code: string): void {
  const key = `${where} ${code}`;
  errors.set(key, (errors.get(key) ?? 0) + 1);
  if (!EXPECTED_ERRORS.has(code)) totals.unexpected += 1;
}

function percentile(sorted: number[], share: number): number {
  const index = Math.ceil(sorted.length * share) - 1;
  return sorted[Math.max(index, 0)] ?? 0;
}

const p95 = (values: number[]): number =>
  percentile(
    [...values].sort((a, b) => a - b),
    0.95,
  );

// ---------------------------------------------------------------- the server

const catalogSchema = z.object({
  champions: z.array(z.object({ value: z.string() })).optional(),
  items: z.array(z.object({ value: z.string() })).optional(),
});

async function api(
  options: Options,
  route: string,
  init: RequestInit = {},
): Promise<unknown> {
  const headers = new Headers(init.headers);
  // In production the server never answers what doesn't look like a browser.
  headers.set("user-agent", USER_AGENT);
  const response = await fetch(`${options.url}/api${route}`, {
    ...init,
    headers,
    signal: AbortSignal.timeout(ACK_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`${route} answered ${response.status}`);
  return response.json();
}

async function loadNames(
  options: Options,
): Promise<Record<VersusMode, string[]>> {
  const names = async (route: string) => {
    const body = catalogSchema.parse(await api(options, route));
    return (body.champions ?? body.items ?? []).map(({ value }) => value);
  };
  const [champion, item, oldItem] = await Promise.all([
    names("/champions"),
    names("/items"),
    names("/oldItems"),
  ]);
  return { champion, splash: champion, ability: champion, item, oldItem };
}

const snapshotSchema = z.object({
  room: z.object({
    round: z
      .object({ id: z.string(), answer: z.object({ name: z.string() }) })
      .nullable(),
  }),
});

// Players are never told the answer, so it is read from the stored room. One
// redis-cli serves the whole run and answers in the order it was asked.
function openAnswers(container: string) {
  const child = spawn("docker", ["exec", "-i", container, "redis-cli"], {
    stdio: ["pipe", "pipe", "inherit"],
  });
  const waiting: ((line: string | null) => void)[] = [];
  let isOpen = true;
  const fail = () => {
    isOpen = false;
    for (const resolve of waiting.splice(0)) resolve(null);
  };
  createInterface({ input: child.stdout }).on("line", (line) =>
    waiting.shift()?.(line),
  );
  child.on("close", fail);
  child.on("error", fail);
  child.stdin.on("error", fail);

  const ask = (command: string) =>
    new Promise<string | null>((resolve) => {
      if (!isOpen) {
        resolve(null);
        return;
      }
      waiting.push(resolve);
      child.stdin.write(`${command}\n`);
    });
  return {
    isReady: async () => (await ask("PING")) === "PONG",
    async find(code: string, roundId: string): Promise<string | null> {
      const line = await ask(`GET ${VersusKeys.room(code)}`);
      if (!line) return null;
      const { round } = snapshotSchema.parse(JSON.parse(line)).room;
      return round?.id === roundId ? round.answer.name : null;
    },
    close: () => child.stdin.end(),
  };
}
type Answers = ReturnType<typeof openAnswers>;

// ------------------------------------------------------------ slow connections

type Relay = { url: string; close: () => void };

// Sits between a player and the server and passes bytes on late and no faster
// than the line allows. It stops reading meanwhile, so the server feels it too.
async function openSlowRelay(origin: string, kbit: number): Promise<Relay> {
  const { hostname, port } = new URL(origin);
  const bytesPerMs = kbit / 8;
  const pass = (from: TcpSocket, to: TcpSocket) => {
    let freeAt = 0;
    from.on("data", (chunk) => {
      const now = performance.now();
      freeAt = Math.max(freeAt, now) + chunk.length / bytesPerMs;
      from.pause();
      setTimeout(() => from.resume(), freeAt - now);
      setTimeout(
        () => {
          if (!to.destroyed) to.write(chunk);
        },
        freeAt - now + SLOW_DELAY_MS,
      );
    });
    from.on("error", () => undefined);
    from.on("close", () => {
      const left = Math.max(freeAt - performance.now(), 0);
      setTimeout(() => to.destroy(), left + SLOW_DELAY_MS);
    });
  };
  const server = createServer((player) => {
    const upstream = connect(Number(port), hostname);
    pass(player, upstream);
    pass(upstream, player);
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("The slow relay has no port");
  }
  return {
    url: `http://127.0.0.1:${address.port}`,
    close: () => server.close(),
  };
}

// ---------------------------------------------------------------- one player

type Account = { token: string; ip: string; isSlow: boolean };
type Sealed = Extract<VersusRoundAsset["asset"], { kind: "sealed" }>;
type Picture = {
  asset: Sealed;
  // The sharpest stage received.
  stage: number;
  isOpen: boolean;
  // After coming back the first stage may be any.
  isCatchingUp: boolean;
};

const clockOffset = (): number => Date.now() - performance.now();
const isWebp = (image: Buffer): boolean =>
  image.toString("latin1", 0, 4) === "RIFF" &&
  image.toString("latin1", 8, 12) === "WEBP";

function openPicture({ iv, data }: Sealed, key: string): boolean {
  try {
    const bytes = Buffer.from(data, "base64");
    const decipher = createDecipheriv(
      "aes-256-gcm",
      Buffer.from(key, "base64"),
      Buffer.from(iv, "base64"),
    );
    decipher.setAuthTag(bytes.subarray(-16));
    return isWebp(
      Buffer.concat([
        decipher.update(bytes.subarray(0, -16)),
        decipher.final(),
      ]),
    );
  } catch {
    return false;
  }
}

// Set from the restart until every player is back.
let isRestarting = false;

type Round = NonNullable<VersusRoomView["round"]>;

class Player {
  view: VersusRoomView | null = null;
  readonly isSlow: boolean;
  private socket: Socket<ServerToClientEvents, ClientToServerEvents>;
  private waiters = new Set<() => void>();
  private closing = false;
  private isDropping = false;
  private isInRoom = false;
  private losses = 0;
  private failures = 0;
  private openedRound = "";
  private openedOffset = 0;
  private loadingSince: number | null = null;
  private loadKind = "";
  private picture: Picture | null = null;
  private returningSince: number | null = null;

  constructor(
    options: Options,
    relay: Relay,
    { token, ip, isSlow }: Account,
    private onRound: (player: Player, round: Round) => void,
  ) {
    this.isSlow = isSlow;
    // Reconnects by itself, as the real client does.
    this.socket = io(isSlow ? relay.url : options.url, {
      transports: ["websocket"],
      auth: { token },
      // What nginx sets. The server caps connections and rooms per address.
      extraHeaders: { "x-real-ip": ip },
      autoConnect: false,
      forceNew: true,
    });
    this.socket.io.on("open", () => {
      this.socket.io.engine.on("packet", ({ data }) => {
        if (typeof data !== "string") return;
        totals.bytes += data.length;
        if (data.startsWith('2["room:state"')) totals.stateBytes += data.length;
      });
    });
    this.socket.on("room:state", (update) =>
      this.receive(applyUpdate(this.view ?? undefined, update)),
    );
    this.socket.on("round:asset", (payload) => this.receiveAsset(payload));
    this.socket.on("round:stage", (payload) => this.receiveStage(payload));
    this.socket.on("connect", () => {
      if (this.view) void this.rejoin(this.view.code);
      this.wake();
    });
    this.socket.on("connect_error", ({ message }) => {
      if (this.losses === 0 || this.closing) return;
      // The server is down for a moment, which the client retries by itself.
      if (this.socket.active) return;
      countError("reconnect", message);
      setTimeout(() => {
        if (!this.closing) this.socket.connect();
      }, backoffMs(this.failures++));
    });
    this.socket.on("disconnect", () => {
      this.losses += 1;
      this.isInRoom = false;
      this.picture = null;
      this.loadingSince = null;
      this.returningSince ??= performance.now();
      if (!this.closing && !this.isDropping && !isRestarting) {
        totals.dropped += 1;
      }
      this.wake();
    });
  }

  /** Connected and seated in the room. */
  get isOnline(): boolean {
    return this.socket.connected && this.isInRoom && !this.closing;
  }

  get isClosed(): boolean {
    return this.closing;
  }

  async connect(): Promise<boolean> {
    const started = performance.now();
    const error = await new Promise<string | null>((resolve) => {
      const settle = (failure: string | null) => {
        this.socket.off("connect", succeed);
        this.socket.off("connect_error", fail);
        resolve(failure);
      };
      const succeed = () => settle(null);
      const fail = ({ message }: Error) => {
        this.socket.disconnect();
        settle(message);
      };
      this.socket.on("connect", succeed);
      this.socket.on("connect_error", fail);
      this.socket.connect();
    });
    if (this.closing) return false;
    totals.requests += 1;
    if (error !== null) {
      countError("connect", error);
      return false;
    }
    this.measure("connect", performance.now() - started);
    return true;
  }

  /** Loses the connection and comes back after a moment, like a phone in a lift. */
  async drop(): Promise<void> {
    if (!this.isOnline || isRestarting) return;
    totals.plannedDrops += 1;
    this.isDropping = true;
    this.socket.disconnect();
    await delay(between(1000, 8000));
    if (!this.closing) this.socket.connect();
    this.isDropping = false;
  }

  async request<E extends keyof VersusRequests>(
    event: E,
    body: VersusRequests[E]["body"],
  ): Promise<VersusAck<VersusRequests[E]["data"]> | null> {
    if (!this.socket.connected || this.closing) return null;
    // socket.io's types can't follow a generic event name through `timeout`.
    const emitter = this.socket.timeout(ACK_TIMEOUT_MS) as unknown as {
      emitWithAck: (
        name: E,
        payload: VersusRequests[E]["body"],
      ) => Promise<VersusAck<VersusRequests[E]["data"]>>;
    };
    const started = performance.now();
    const { losses } = this;
    const reply = await emitter.emitWithAck(event, body).catch(() => null);
    // A reply lost because the test is ending, or the player was cut off, says
    // nothing about the server.
    if (this.closing || (!reply && losses !== this.losses)) return null;
    totals.requests += 1;
    if (!reply) {
      countError(event, "NO_REPLY");
      return null;
    }
    this.measure(event, performance.now() - started);
    if (reply.ok) {
      if (event === "room:create" || event === "room:join")
        this.isInRoom = true;
    } else {
      // The round had started, and then the clock went back to before it.
      const isClock =
        reply.error === "NOT_STARTED" &&
        clockOffset() < this.openedOffset - MIN_CLOCK_STEP_MS;
      countError(event, isClock ? "CLOCK_STEPPED_BACK" : reply.error);
    }
    return reply;
  }

  /** Resolves false when the player left or the time ran out first. */
  waitFor(
    isDone: (view: VersusRoomView) => boolean,
    timeoutMs: number,
  ): Promise<boolean> {
    return new Promise((resolve) => {
      const check = () => {
        const done = this.view !== null && isDone(this.view);
        if (done || this.closing) finish(done);
      };
      const finish = (done: boolean) => {
        clearTimeout(timer);
        this.waiters.delete(check);
        resolve(done);
      };
      const timer = setTimeout(() => finish(false), timeoutMs);
      this.waiters.add(check);
      check();
    });
  }

  async close(): Promise<void> {
    if (this.closing) return;
    this.closing = true;
    this.wake();
    // A round that never finished loading counts for as long as it was waited for.
    if (this.loadingSince !== null) {
      const waited = performance.now() - this.loadingSince;
      if (waited > MAX_ROUND_LOAD_MS) this.measureLoad(waited);
    }
    if (this.socket.connected) {
      // Without the reply the server may hold the seat, and the room, for minutes.
      await this.socket
        .timeout(ACK_TIMEOUT_MS)
        .emitWithAck("room:leave", {})
        .catch(() => undefined);
    }
    this.socket.disconnect();
  }

  // A slow line is slow whatever the server does, so it is counted on its own.
  private measure(name: string, ms: number): void {
    measure(this.isSlow ? `${name}${SLOW}` : name, ms);
  }

  // The server prepares later rounds during the result screen, but not the first.
  private measureLoad(ms: number): void {
    this.measure(ROUND_LOAD, ms);
    this.measure(`${ROUND_LOAD}, ${this.loadKind}`, ms);
  }

  private wake(): void {
    for (const check of this.waiters) check();
  }

  private async rejoin(code: string): Promise<void> {
    const reply = await this.request("room:join", { code });
    if (reply?.ok) {
      this.failures = 0;
      this.wake();
      return;
    }
    if (reply?.error !== "RATE_LIMITED" && reply?.error !== "INTERNAL") return;
    await delay(backoffMs(this.failures++));
    if (this.socket.connected && !this.isInRoom) await this.rejoin(code);
  }

  private receiveAsset({ roundId, asset }: VersusRoundAsset): void {
    const now = performance.now();
    // A round without a picture has nothing to wait for.
    if (this.loadingSince !== null && asset.kind === "sealed") {
      this.measureLoad(now - this.loadingSince);
    }
    this.loadingSince = null;
    if (this.returningSince !== null && asset.kind === "sealed") {
      this.measure(
        isRestarting ? "picture back, restart" : "picture back, drop",
        now - this.returningSince,
      );
    }
    this.picture =
      asset.kind === "sealed"
        ? {
            asset,
            stage: 0,
            isOpen: false,
            isCatchingUp: this.returningSince !== null,
          }
        : null;
    this.returningSince = null;
    if (this.view) this.tryOpen(this.view);
    void this.request("round:ready", { roundId });
  }

  private tryOpen({ round, serverNow }: VersusRoomView): void {
    const { picture } = this;
    if (!picture || picture.isOpen || round?.asset?.id !== picture.asset.id) {
      return;
    }
    if (round.startsAt !== null && serverNow < round.startsAt) {
      countError("picture", "KEY_BEFORE_START");
    }
    picture.isOpen = openPicture(picture.asset, round.asset.key);
    if (!picture.isOpen) countError("picture", "WONT_OPEN");
  }

  private receiveStage({ assetId, stage, image }: VersusRoundStage): void {
    const { picture, view } = this;
    if (!picture || picture.asset.id !== assetId) {
      countError("picture", "STAGE_OF_ANOTHER");
      return;
    }
    if (!isWebp(Buffer.from(image.slice(0, 16), "base64"))) {
      countError("picture", "BAD_STAGE");
    }
    const startsAt = view?.round?.startsAt ?? null;
    // A solver and the result screen get the sharp stage out of turn.
    const isInTurn = view?.phase === "in_round" && !view.me.answer;
    if (isInTurn && startsAt !== null && !picture.isCatchingUp) {
      const every = stageMs(view);
      const late = Date.now() - (startsAt + (stage - 1) * every);
      this.measure("picture stage delay", Math.max(late, 0));
      if (stage !== picture.stage + 1) countError("picture", "STAGE_SKIPPED");
      // Sent one step early, so after that the player sees it too late.
      if (late > every) {
        countError("picture", this.isSlow ? "STAGE_LATE_SLOW" : "STAGE_LATE");
      }
    }
    picture.isCatchingUp = false;
    picture.stage = stage;
  }

  private receive(view: VersusRoomView): void {
    // Only comparable because both ends run on this machine's clock.
    this.measure("state delivery", Math.max(Date.now() - view.serverNow, 0));
    const { round } = view;
    if (this.view?.phase === "round_end" && view.phase !== "round_end") {
      const { picture } = this;
      if (picture && !picture.isOpen) countError("picture", "NEVER_OPENED");
      if (picture && picture.stage !== SHARP)
        countError("picture", "NOT_SHARP");
      this.picture = null;
    }
    if (
      view.phase === "preparing_round" &&
      !round &&
      this.loadingSince === null
    ) {
      this.loadingSince = performance.now();
      const isFirst = this.view?.phase === "lobby";
      this.loadKind = isRestarting ? "restart" : isFirst ? "first" : "later";
    }
    if (
      view.phase === "in_round" &&
      round?.startsAt &&
      view.serverNow >= round.startsAt &&
      round.id !== this.openedRound
    ) {
      this.openedRound = round.id;
      this.openedOffset = clockOffset();
      this.measure("round start delay", Date.now() - round.startsAt);
      this.onRound(this, round);
    }
    this.view = view;
    this.tryOpen(view);
    this.wake();
  }
}

// ---------------------------------------------------------------- one room

type Context = {
  options: Options;
  names: Record<VersusMode, string[]>;
  answers: Answers;
  relay: Relay;
  // When the first games start, for `--together`.
  startAt: number | null;
  stop: AbortSignal;
};

async function playRound(
  { options, names, answers, stop }: Context,
  player: Player,
  round: Round,
): Promise<void> {
  const code = player.view?.code ?? "";
  if (Math.random() < options.drops) {
    void delay(between(0, options["time-limit"] * 500)).then(() =>
      player.drop(),
    );
  }
  const answer = await answers.find(code, round.id);
  if (answer === null && player.isOnline && !stop.aborted) {
    countError("answer lookup", "NOT_FOUND");
  }
  // A few players never get there, so some rounds run to the time limit.
  const solveAt = Date.now() + between(0.1, 1.2) * options["time-limit"] * 1000;
  const wrong = names[round.mode].filter((name) => name !== answer);

  while (!stop.aborted) {
    await delay(between(1500, 5000));
    const { view } = player;
    if (player.isClosed) return;
    if (!player.isOnline || view?.pause) continue;
    if (view?.phase !== "in_round" || view.round?.id !== round.id) return;
    // After a restart the room is as it was last saved, maybe before the start.
    if (view.serverNow < (view.round.startsAt ?? 0)) continue;
    const isSolving = answer !== null && Date.now() >= solveAt;
    const guess = isSolving ? answer : pick(wrong);
    if (guess === undefined) return;
    wrong.splice(wrong.indexOf(guess), 1);
    const reply = await player.request("guess:submit", { guess });
    if (reply?.ok && reply.correct) {
      if (Math.random() < 0.3) {
        await player.request("chat:send", { text: "got it" });
      }
      return;
    }
  }
}

// The draws are seeded, so two runs with one seed play the same games.
function gameSettings(
  options: Options,
  random: () => number,
): Partial<VersusSettings> {
  let left =
    random() * options.modes.reduce((sum, { weight }) => sum + weight, 0);
  const drawn = options.modes.find(({ weight }) => (left -= weight) < 0);
  const { mode } = drawn ?? options.modes[0] ?? { mode: "splash" as const };
  return {
    rounds: options.rounds,
    timeLimitSec: options["time-limit"],
    modes: [mode],
    // Speed scoring keeps a round going until everyone has solved it.
    scoring: random() < 0.5 ? "first" : "speed",
    blur: random() < 0.5 ? "smooth" : "blocky",
    monochrome: random() < options.modifiers,
    flipped: random() < options.modifiers,
  };
}

async function playGames(
  { options, stop, startAt }: Context,
  host: Player,
  guests: Player[],
  random: () => number,
): Promise<void> {
  // The longest each round can take, with room for pauses and a slow server.
  const longest =
    options.rounds * (options["time-limit"] + 40) * 1000 + 180_000;
  let isFirst = true;
  while (!stop.aborted) {
    // Someone cut off can't get ready, and the room waits for them.
    if (![host, ...guests].every((player) => player.isOnline)) {
      await delay(500);
      continue;
    }
    if (host.view?.phase === "game_end") await host.request("game:lobby", {});
    await host.request("room:settings", {
      settings: gameSettings(options, random),
    });
    await Promise.all(
      guests.map((guest) => guest.request("room:ready", { ready: true })),
    );
    if (isFirst && startAt !== null) {
      const wait = Math.max(startAt - performance.now(), 0);
      await delay(wait, undefined, { signal: stop }).catch(() => undefined);
    }
    isFirst = false;
    if (stop.aborted) return;
    const started = await host.request("game:start", {});
    if (!started?.ok) {
      await delay(2000);
      continue;
    }
    const ended = await host.waitFor(
      ({ phase }) => phase === "game_end",
      longest,
    );
    if (stop.aborted) return;
    if (!ended || host.view?.endReason !== "completed") {
      totals.brokenGames += 1;
      return;
    }
    totals.games += 1;
    await delay(between(1000, 3000));
  }
}

async function runRoom(
  context: Context,
  accounts: Account[],
  index: number,
  online: Set<Player>,
): Promise<void> {
  const { options, relay, stop } = context;
  const players = accounts.map((account, seat) => {
    const player = new Player(options, relay, account, (self, round) => {
      if (seat === 0) totals.rounds += 1;
      playRound(context, self, round).catch((error: unknown) => {
        countError("bot", messageOf(error));
      });
    });
    online.add(player);
    return player;
  });
  const connected = await Promise.all(players.map((p) => p.connect()));
  const [host, ...guests] = players.filter((_, seat) => connected[seat]);
  if (!host || guests.length === 0 || stop.aborted) return;

  const created = await host.request("room:create", {});
  if (!created?.ok) return;
  await host.request("room:settings", {
    settings: { maxPlayers: players.length },
  });
  await Promise.all(
    guests.map((guest) =>
      guest.request("room:join", { code: created.roomCode }),
    ),
  );
  await playGames(context, host, guests, seeded(options.seed + index + 1));
}

// ---------------------------------------------------------------- the run

const run = promisify(execFile);

const MIB: Record<string, number> = { KiB: 1 / 1024, MiB: 1, GiB: 1024 };

async function containerUsage(name: string) {
  try {
    const { stdout } = await run("docker", [
      "stats",
      "--no-stream",
      "--format",
      "{{.CPUPerc}} {{.MemUsage}}",
      name,
    ]);
    const [, cpu, memory, unit = ""] =
      /^([\d.]+)% ([\d.]+)([KMG]iB)/.exec(stdout.trim()) ?? [];
    if (!cpu || !memory) return null;
    return { cpu: Number(cpu), memory: Number(memory) * (MIB[unit] ?? 1) };
  } catch {
    return null;
  }
}

const liveSchema = z.object({
  live: z.object({
    connections: z.number(),
    rooms: z.number(),
    playing: z.number(),
  }),
});

// One sample of the run; null where there was nothing to measure.
type Point = {
  seconds: number;
  players: number | null;
  rooms: number | null;
  guess: number | null;
  delivery: number | null;
  load: number | null;
  cpu: number | null;
  memory: number | null;
  megabits: number;
  errors: number;
};

async function watch(
  options: Options,
  points: Point[],
  stop: AbortSignal,
): Promise<void> {
  const started = performance.now();
  const seen = new Map<string, number>();
  const recent = (name: string): number | null => {
    const list = samples.get(name) ?? [];
    const fresh = list.slice(seen.get(name) ?? 0);
    seen.set(name, list.length);
    return fresh.length ? Math.round(p95(fresh)) : null;
  };
  let last = { at: started, bytes: 0, errors: 0 };
  while (!stop.aborted) {
    await delay(REPORT_MS, undefined, { signal: stop }).catch(() => undefined);
    if (stop.aborted) return;
    const [stats, usage] = await Promise.all([
      api(options, "/stats/versus").then(
        (body) => liveSchema.parse(body).live,
        () => null,
      ),
      containerUsage(options.api),
    ]);
    // Everyone is leaving by now, which isn't a sample of the load.
    if (stop.aborted) return;
    const now = {
      at: performance.now(),
      bytes: totals.bytes,
      errors: totals.unexpected,
    };
    const point: Point = {
      seconds: Math.round((now.at - started) / 1000),
      players: stats?.connections ?? null,
      rooms: stats?.rooms ?? null,
      guess: recent("guess:submit"),
      delivery: recent("state delivery"),
      load: recent(ROUND_LOAD),
      cpu: usage?.cpu ?? null,
      memory: usage?.memory ?? null,
      megabits: ((now.bytes - last.bytes) * 8) / 1000 / (now.at - last.at),
      errors: now.errors - last.errors,
    };
    last = now;
    points.push(point);
    const show = (value: number | null) => value ?? "-";
    console.log(
      [
        `${point.seconds}s`.padStart(5),
        `${show(point.players)} players, ${show(point.rooms)} rooms`,
        `p95 ms: guess ${show(point.guess)}, delivery ${show(point.delivery)}, round load ${show(point.load)}`,
        `api ${show(point.cpu)} % CPU, ${show(point.memory)} MiB`,
        `${totals.unexpected} errors`,
      ].join(" | "),
    );
  }
}

type Latency = [name: string, ...counts: number[]];

function summarise(
  options: Options,
  seconds: number,
  botDelay: number,
  clockJump: number,
) {
  const failures: string[] = [];
  const latencies = [...samples]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, values]): Latency => {
      const sorted = [...values].sort((a, b) => a - b);
      const at = (share: number) => Math.round(percentile(sorted, share));
      const isPicture =
        name.startsWith(ROUND_LOAD) || name.startsWith("picture back");
      const allowed = isPicture ? MAX_ROUND_LOAD_MS : options["max-p95"];
      // How long a drop or a restart lasts isn't up to the server.
      const isLimited = !name.endsWith(SLOW) && !/, (restart|drop)$/.test(name);
      if (isLimited && at(0.95) > allowed)
        failures.push(`${name} p95 ${at(0.95)} ms`);
      return [name, sorted.length, at(0.5), at(0.95), at(0.99), at(1)];
    });
  if (totals.rounds === 0) failures.push("no round was played");
  if (totals.unexpected > totals.requests * MAX_ERROR_SHARE) {
    failures.push(`${totals.unexpected} unexpected errors`);
  }
  if (totals.dropped) failures.push(`${totals.dropped} dropped connections`);
  if (totals.neverBack) {
    failures.push(`${totals.neverBack} players never got back`);
  }
  if (totals.brokenGames) {
    failures.push(`${totals.brokenGames} games cut short`);
  }
  const warnings: string[] = [];
  if (botDelay > MAX_BOT_DELAY_MS) {
    warnings.push(
      `the bots themselves lagged (event loop p99 ${Math.round(botDelay)} ms), use fewer rooms`,
    );
  }
  if (clockJump > MAX_CLOCK_JUMP_MS) {
    warnings.push(
      `this machine's clock jumped by ${Math.round(clockJump)} ms, which moves round times and can cause NOT_STARTED errors`,
    );
  }
  const megabits = (totals.bytes * 8) / 1e6 / seconds;
  return {
    setup: `${new Date().toISOString()}, ${options.url}: ${options.rooms} rooms of ${options.players.min}-${options.players.max} players, ${options.ramp} s ramp, ${options.duration} s hold, ${options.rounds} rounds of ${options["time-limit"]} s, modes ${options.modes.map(({ mode, weight }) => `${mode}:${weight}`).join(", ")}, modifiers ${options.modifiers}, slow ${options.slow} at ${options["slow-kbit"]} kbit/s, drops ${options.drops}, restart ${options.restart ?? "never"}${options.together ? ", all at once" : ""}, seed ${options.seed}`,
    failures,
    warning: warnings.length ? `Unreliable: ${warnings.join("; ")}` : null,
    limits: { latency: options["max-p95"], load: MAX_ROUND_LOAD_MS },
    tiles: [
      ["Rounds started", totals.rounds.toLocaleString("en")],
      ["Games finished", totals.games.toLocaleString("en")],
      ["Requests", totals.requests.toLocaleString("en")],
      ["Planned drops", totals.plannedDrops.toLocaleString("en")],
      ["Unexpected errors", totals.unexpected.toLocaleString("en")],
      ["Average received", `${megabits.toFixed(1)} Mbit/s`],
      [
        "Of it, snapshots",
        `${((totals.stateBytes * 8) / 1e6 / seconds).toFixed(1)} Mbit/s`,
      ],
    ],
    latencies,
    errors: [...errors],
  };
}
type Summary = ReturnType<typeof summarise>;

function printSummary({
  latencies,
  tiles,
  errors: counts,
  warning,
  failures,
}: Summary): void {
  const row = ([name = "", ...cells]: (string | number)[]) =>
    String(name).padEnd(36) +
    cells.map((cell) => String(cell).padStart(9)).join("");
  console.log(`\n${row(["ms", "count", "p50", "p95", "p99", "max"])}`);
  for (const latency of latencies) console.log(row(latency));
  console.log(`\n${tiles.map((tile) => tile.join(": ")).join(", ")}`);
  for (const [name, count] of counts) console.log(`  ${name}: ${count}`);
  if (warning) console.log(`\n${warning}`);
  console.log(failures.length ? `\nFAIL: ${failures.join(", ")}` : "\nPASS");
}

async function writeReport(summary: Summary, points: Point[]): Promise<string> {
  const template = await readFile(path.join(__dirname, "report.html"), "utf8");
  // A "<" in the data could otherwise close the script element.
  const data = JSON.stringify({ ...summary, points }).replace(/</g, "\\u003c");
  const name = `versus-${new Date().toISOString().replace(/[:.]/g, "-")}.html`;
  const file = path.join(REPORT_DIR, name);
  await mkdir(REPORT_DIR, { recursive: true });
  await writeFile(
    file,
    template.replace('"__REPORT__"', () => data),
  );
  return file;
}

// As a deploy does it: everyone is cut off at once and nothing is cached after.
async function restartApi(
  { api: container }: Options,
  online: Set<Player>,
  stop: AbortSignal,
): Promise<void> {
  isRestarting = true;
  const started = performance.now();
  const since = () => Math.round(performance.now() - started);
  await run("docker", ["restart", container]);
  console.log(`Restarted ${container} in ${since()} ms`);
  const isBack = (player: Player) => player.isOnline || player.isClosed;
  let back = 0;
  while (!stop.aborted && since() < 60_000) {
    back = [...online].filter(isBack).length;
    if (back === online.size) break;
    await delay(100);
  }
  if (stop.aborted) return;
  totals.neverBack = online.size - back;
  measure("everyone back, restart", since());
  console.log(`${back} of ${online.size} players back after ${since()} ms`);
  // Pictures are made again after the players return.
  await delay(30_000, undefined, { signal: stop }).catch(() => undefined);
  isRestarting = false;
}

async function main(): Promise<void> {
  const options = readOptions();
  const names = await loadNames(options);
  const answers = openAnswers(options.redis);
  if (!(await answers.isReady())) {
    throw new Error(`No Redis in the container ${options.redis}`);
  }

  const { min, max } = options.players;
  const random = seeded(options.seed);
  // A new block per run, so reruns don't meet the last run's rate limits.
  const block = Math.floor(between(0, 256));
  const rooms = Array.from({ length: options.rooms }, (_, room) =>
    Array.from(
      { length: min + Math.floor(random() * (max + 1 - min)) },
      () => ({
        token: "",
        ip: `10.${block}.${room >> 8}.${room & 255}`,
        isSlow: random() < options.slow,
      }),
    ),
  );
  const accounts = rooms.flat();
  const stopping = new AbortController();
  const stop = stopping.signal;
  process.once("SIGINT", () => stopping.abort());

  const relay = await openSlowRelay(options.url, options["slow-kbit"]);
  const limit = pLimit(10);
  const online = new Set<Player>();
  const loop = monitorEventLoopDelay({ resolution: 10 });
  let passed = false;
  try {
    console.log(
      `Creating ${accounts.length} users for ${rooms.length} rooms on ${options.url}`,
    );
    await Promise.all(
      accounts.map((account, index) =>
        limit(async () => {
          if (stop.aborted) return;
          const body = await api(options, "/user", {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "x-forwarded-for": account.ip,
            },
            body: JSON.stringify({ nickname: `Load${index}` }),
          });
          account.token = z.object({ token: z.string() }).parse(body).token;
        }),
      ),
    );

    const started = performance.now();
    const offsets = [clockOffset()];
    const clock = setInterval(() => offsets.push(clockOffset()), 500);
    loop.enable();
    const points: Point[] = [];
    const watching = watch(options, points, stop);
    const context: Context = {
      options,
      names,
      answers,
      relay,
      startAt: options.together ? started + options.ramp * 1000 + 3000 : null,
      stop,
    };
    if (options.restart !== undefined) {
      const wait = (options.ramp + options.restart) * 1000;
      delay(wait, undefined, { signal: stop })
        .then(() => restartApi(options, online, stop))
        .catch((error: unknown) => {
          if (!stop.aborted) countError("restart", messageOf(error));
        });
    }
    const running = rooms.map(async (room, index) => {
      const wait = (options.ramp * 1000 * index) / rooms.length;
      await delay(wait, undefined, { signal: stop }).catch(() => undefined);
      if (stop.aborted) return;
      await runRoom(context, room, index, online);
    });
    await delay((options.ramp + options.duration) * 1000, undefined, {
      signal: stop,
    }).catch(() => undefined);
    const botDelay = loop.percentile(99) / 1e6;
    const seconds = (performance.now() - started) / 1000;
    clearInterval(clock);
    stopping.abort();
    await Promise.all([...online].map((player) => player.close()));
    await Promise.all([...running, watching]);
    const clockJump = Math.max(...offsets) - Math.min(...offsets);
    const summary = summarise(options, seconds, botDelay, clockJump);
    printSummary(summary);
    console.log(`Charts: ${await writeReport(summary, points)}`);
    passed = summary.failures.length === 0;
  } finally {
    stopping.abort();
    await Promise.all([...online].map((player) => player.close()));
    answers.close();
    relay.close();
    const removed = await Promise.allSettled(
      accounts
        .filter(({ token }) => token)
        .map(({ token, ip }) =>
          limit(() =>
            api(options, "/user", {
              method: "DELETE",
              headers: {
                authorization: `Bearer ${token}`,
                "x-forwarded-for": ip,
              },
            }),
          ),
        ),
    );
    const left = removed.filter(({ status }) => status === "rejected").length;
    if (left) console.error(`Could not delete ${left} of the users it created`);
  }
  process.exitCode = passed ? 0 : 1;
}

main().catch((error: unknown) => {
  console.error(messageOf(error));
  process.exitCode = 1;
});

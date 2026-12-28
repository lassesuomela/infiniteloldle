import type { Server as HttpServer } from "http";
import { Server, type Socket } from "socket.io";
import type { z } from "zod";
import { logger } from "../configs/logger";
import { SOCKET_LIMITS } from "../configs/versus";
import * as userV2 from "../models/v2/user";
import * as schemas from "../schemas/versus";
import { VersusError } from "../services/errors";
import { createVersusEngine, type VersusUser } from "../services/versus/engine";
import { createPictures } from "../services/versus/pictures";
import {
  createVersusStatsRecorder,
  setVersusStatsSource,
  type LiveStats,
} from "../services/versus/stats";
import type { ServerToClientEvents, VersusRequests } from "../types/versus";
import { addressKey } from "./address";
import { createRateLimiter } from "./rateLimit";

type Incoming = Record<string, (payload: unknown, ack: unknown) => void>;
type SocketData = { user: VersusUser; ip: string };
type VersusSocket = Socket<
  Incoming,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

// How stale a stored peak or the current hour can be if the process dies.
const STATS_INTERVAL_MS = 10_000;
// Every client payload is a few dozen bytes.
const MAX_MESSAGE_BYTES = 4096;
// randomBytes(46).toString("base64"). Anything else can't be a user, so it
// never costs a database lookup.
const TOKEN_FORMAT = /^[A-Za-z0-9+/]{62}==$/;

const createLimiters = () => ({
  handshake: createRateLimiter({ burst: 30, perSecond: 0.5 }),
  create: createRateLimiter({ burst: 3, perSecond: 0.2 }),
  join: createRateLimiter({ burst: 10, perSecond: 1 }),
  guess: createRateLimiter({ burst: 5, perSecond: 3 }),
  chat: createRateLimiter({ burst: 5, perSecond: 1 }),
  other: createRateLimiter({ burst: 20, perSecond: 5 }),
  // Every packet, including event names nobody listens to.
  packets: createRateLimiter({ burst: 40, perSecond: 15 }),
});

// nginx sets x-real-ip; without it every player shares a proxy's address.
function clientIp(socket: VersusSocket): string {
  const header = socket.handshake.headers["x-real-ip"];
  return addressKey(
    typeof header === "string" && header ? header : socket.handshake.address,
  );
}

export function attachVersus(
  server: HttpServer,
  {
    corsOrigin,
    pictureDir,
    pictureRefreshHour,
  }: {
    corsOrigin?: string | undefined;
    pictureDir?: string | undefined;
    pictureRefreshHour?: number;
  } = {},
) {
  const io = new Server<
    Incoming,
    ServerToClientEvents,
    Record<string, never>,
    SocketData
  >(server, {
    serveClient: false,
    // The client never polls, so the polling transport would only be surface.
    transports: ["websocket"],
    maxHttpBufferSize: MAX_MESSAGE_BYTES,
    ...(corsOrigin ? { cors: { origin: corsOrigin } } : {}),
  });
  const sessions = new Map<number, VersusSocket>();
  const limiters = createLimiters();

  const pictures = createPictures({
    dir: pictureDir,
    refreshHour: pictureRefreshHour,
  });
  const engine = createVersusEngine(
    {
      state: (userId, view) => sessions.get(userId)?.emit("room:state", view),
      asset: (userId, payload) =>
        sessions.get(userId)?.emit("round:asset", payload),
      stage: (userId, payload) =>
        sessions.get(userId)?.emit("round:stage", payload),
      removed: (userId, reason) =>
        sessions.get(userId)?.emit("room:removed", { reason }),
    },
    { pictures: pictures.cache },
  );
  const restored = engine.restore().catch((err: unknown) => {
    logger.error({ err }, "Failed to restore versus rooms");
  });

  const liveStats = (): LiveStats => ({
    connections: io.engine.clientsCount,
    ...engine.summary(),
  });
  const stats = createVersusStatsRecorder(liveStats);
  setVersusStatsSource({ live: liveStats, history: () => stats.history() });
  stats.start(STATS_INTERVAL_MS);

  async function authenticate(socket: VersusSocket): Promise<void> {
    const ip = clientIp(socket);
    const fromSameIp = () =>
      [...io.of("/").sockets.values()].filter((other) => other.data.ip === ip)
        .length;
    // The connection being refused is already counted.
    if (io.engine.clientsCount > SOCKET_LIMITS.maxConnections) {
      throw new VersusError("SERVER_FULL");
    }
    if (!limiters.handshake.allow(ip)) throw new VersusError("RATE_LIMITED");

    const token: unknown = socket.handshake.auth["token"];
    if (typeof token !== "string" || !TOKEN_FORMAT.test(token)) {
      throw new VersusError("UNAUTHORIZED");
    }
    const user = await userV2.findByToken(token);
    if (!user) throw new VersusError("UNAUTHORIZED");
    await restored;
    if (fromSameIp() >= SOCKET_LIMITS.maxConnectionsPerAddress) {
      throw new VersusError("RATE_LIMITED");
    }
    socket.data = { user: { id: user.id, nickname: user.nickname }, ip };
  }

  io.use((socket, next) => {
    authenticate(socket).then(
      () => next(),
      (err: unknown) => {
        if (err instanceof VersusError) {
          if (err.code === "SERVER_FULL") stats.count("refused");
          logger.warn(
            { code: err.code, ip: clientIp(socket) },
            "Versus handshake refused",
          );
          next(new Error(err.code));
          return;
        }
        logger.error({ err }, "Versus authentication failed");
        next(new Error("INTERNAL"));
      },
    );
  });

  function listen(socket: VersusSocket): void {
    const { user } = socket.data;

    socket.use((_packet, next) => {
      if (limiters.packets.allow(user.id)) {
        next();
        return;
      }
      logger.warn(
        { userId: user.id, socketId: socket.id },
        "Versus packet rate limit exceeded, disconnecting",
      );
      socket.disconnect(true);
    });

    function on<E extends keyof VersusRequests>(
      event: E,
      limit: keyof typeof limiters,
      schema: z.ZodType<VersusRequests[E]["body"]>,
      run: (
        body: VersusRequests[E]["body"],
      ) => VersusRequests[E]["data"] | Promise<VersusRequests[E]["data"]>,
    ): void {
      const respond = async (payload: unknown, ack: unknown) => {
        const reply = (body: object) => {
          if (typeof ack === "function") ack(body);
        };
        try {
          if (!limiters[limit].allow(user.id)) {
            throw new VersusError("RATE_LIMITED");
          }
          const parsed = schema.safeParse(payload);
          if (!parsed.success) throw new VersusError("INVALID_PAYLOAD");
          const data = await run(parsed.data);
          logger.debug({ userId: user.id, event }, "Versus request handled");
          reply({ ok: true, ...data });
        } catch (err) {
          if (err instanceof VersusError) {
            if (err.code === "SERVER_FULL") stats.count("refused");
            if (err.code === "RATE_LIMITED") {
              logger.warn(
                { userId: user.id, event },
                "Versus request rate limited",
              );
            } else {
              logger.debug(
                { userId: user.id, event, code: err.code },
                "Versus request refused",
              );
            }
            reply({ ok: false, error: err.code, ...err.details });
            return;
          }
          logger.error({ err, event, userId: user.id }, "Versus event failed");
          reply({ ok: false, error: "INTERNAL" });
        }
      };
      // Widened: socket.io can't type a listener for a generic event name.
      const name: string = event;
      socket.on(name, (payload, ack) => {
        void respond(payload, ack);
      });
    }

    const done = (action: () => void) => () => {
      action();
      return {};
    };

    on("room:create", "create", schemas.noBody, () => {
      const created = engine.create(user, socket.data.ip);
      stats.count("roomsCreated");
      stats.sample();
      return created;
    });
    on("room:join", "join", schemas.roomCodeBody, ({ code }) => {
      const joined = engine.join(user, code);
      stats.sample();
      return joined;
    });
    on(
      "room:leave",
      "other",
      schemas.noBody,
      done(() => engine.leave(user.id)),
    );
    on("room:kick", "other", schemas.kickBody, ({ playerId }) => {
      engine.kick(user.id, playerId);
      return {};
    });
    on("room:settings", "other", schemas.settingsBody, ({ settings }) => {
      engine.updateSettings(user.id, settings);
      return {};
    });
    on("room:ready", "other", schemas.readyBody, ({ ready }) => {
      engine.setReady(user.id, ready);
      return {};
    });
    on("game:start", "other", schemas.startBody, ({ force }) => {
      engine.start(user.id, force ?? false);
      stats.count("gamesStarted");
      stats.sample();
      return {};
    });
    on(
      "game:resume",
      "other",
      schemas.noBody,
      done(() => engine.resume(user.id)),
    );
    on(
      "game:lobby",
      "other",
      schemas.noBody,
      done(() => engine.returnToLobby(user.id)),
    );
    on("round:ready", "other", schemas.roundReadyBody, ({ roundId }) => {
      engine.roundReady(user.id, roundId);
      return {};
    });
    on("guess:submit", "guess", schemas.versusGuessBody, ({ guess }) =>
      engine.guess(user.id, guess),
    );
    on("chat:send", "chat", schemas.chatBody, ({ text }) => {
      engine.chat(user.id, text);
      return {};
    });
  }

  io.on("connection", (socket) => {
    const { id } = socket.data.user;
    const previous = sessions.get(id);
    sessions.set(id, socket);
    logger.info(
      { userId: id, socketId: socket.id, ip: socket.data.ip },
      "Versus socket connected",
    );
    if (previous) {
      logger.info(
        { userId: id, socketId: socket.id, replacedSocketId: previous.id },
        "Versus session replaced",
      );
      // The new session has to join again, which also resends the round.
      engine.disconnect(id);
      previous.emit("session:replaced");
      previous.disconnect(true);
    }
    listen(socket);
    stats.sample();
    socket.on("disconnect", (reason) => {
      logger.info(
        { userId: id, socketId: socket.id, reason },
        "Versus socket disconnected",
      );
      if (sessions.get(id) !== socket) return;
      sessions.delete(id);
      engine.disconnect(id);
    });
  });

  return {
    /**
     * Pauses and saves every game before the process exits. The sockets stay
     * open, so the clients see a lost connection and reconnect by themselves.
     */
    async suspend(): Promise<void> {
      pictures.stop();
      await Promise.all([engine.suspend(), stats.stop()]);
    },

    async close(): Promise<void> {
      logger.info(
        { connections: io.engine.clientsCount },
        "Closing versus server",
      );
      pictures.stop();
      engine.close();
      await io.close();
      setVersusStatsSource(null);
      await stats.stop();
    },
  };
}

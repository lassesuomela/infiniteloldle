import { randomInt, randomUUID } from "crypto";
import { logger } from "../../configs/logger";
import type {
  VersusRoundAsset,
  VersusRoomView,
  VersusSettings,
} from "../../types/versus";
import { VersusError } from "../errors";
import type { LoadedTarget, RoundAsset } from "../modes/types";
import type { VersusFeedback } from "../../types/versus";
import { addMessage } from "./chat";
import { loadContent, loadTarget } from "./content";
import {
  advanceClock,
  applyGuess,
  attachRound,
  checkGuess,
  finish,
  markReady,
  settle,
} from "./game";
import * as lobby from "./lobby";
import * as presence from "./presence";
import {
  findPlayer,
  isPlaying,
  newRoom,
  RULES,
  type Room,
  type Round,
  type VersusUser,
} from "./room";
import { deleteRoom, loadRooms, saveRoom, touchRoom } from "./snapshot";
import { viewFor } from "./view";

export type { VersusUser } from "./room";

export type VersusNotifier = {
  state: (userId: number, view: VersusRoomView) => void;
  asset: (userId: number, payload: VersusRoundAsset) => void;
  removed: (userId: number, reason: "kicked" | "closed") => void;
};

type Runtime = {
  room: Room;
  // Guesses and timers run one at a time, in the order they arrived.
  queue: Promise<unknown>;
  timer: NodeJS.Timeout | null;
  current: {
    roundId: string;
    target: LoadedTarget<VersusFeedback>;
    asset: RoundAsset;
  } | null;
  loading: string | null;
  saved: string;
  // Who opened the room. Not stored, so restored rooms don't count against anyone.
  creatorIp: string | null;
  // Last player action, or now while a game runs. A connected lobby would
  // otherwise hold its slot forever.
  activeAt: number;
  activePhase: Room["phase"];
};

const CODE_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

const randomCode = (): string =>
  Array.from({ length: 8 }, () =>
    CODE_CHARS.charAt(randomInt(CODE_CHARS.length)),
  ).join("");

const roundKey = (room: Room): string =>
  `${room.gameNumber}:${room.roundNumber}`;

// Everything worth writing to Redis. A wrong guess changes none of it.
const signature = (room: Room): string =>
  JSON.stringify([
    room.phase,
    room.roundNumber,
    room.hostId,
    room.settings,
    room.pausedAt,
    room.players.map((p) => [p.id, p.connected, p.away, p.score]),
  ]);

const isAbandoned = (room: Room): boolean =>
  room.players.length === 0 ||
  (!isPlaying(room) &&
    room.players.every((p) => !p.connected && p.heldUntil === null));

export function createVersusEngine(notifier: VersusNotifier) {
  const rooms = new Map<string, Runtime>();
  const roomOf = new Map<number, string>();

  const runtimeFor = (
    room: Room,
    creatorIp: string | null = null,
  ): Runtime => ({
    room,
    creatorIp,
    queue: Promise.resolve(),
    timer: null,
    current: null,
    loading: null,
    saved: "",
    activeAt: Date.now(),
    activePhase: room.phase,
  });

  const lookup = (userId: number): Runtime | null => {
    const runtime = rooms.get(roomOf.get(userId) ?? "");
    return runtime && findPlayer(runtime.room, userId) ? runtime : null;
  };

  const requireRoom = (userId: number): Runtime => {
    const runtime = lookup(userId);
    if (!runtime) throw new VersusError("NOT_IN_ROOM");
    return runtime;
  };

  function enqueue<T>(runtime: Runtime, task: () => Promise<T>): Promise<T> {
    const result = runtime.queue.then(task);
    runtime.queue = result.catch(() => undefined);
    return result;
  }

  function destroy(runtime: Runtime): void {
    const { code, players } = runtime.room;
    if (runtime.timer) clearTimeout(runtime.timer);
    rooms.delete(code);
    for (const { id } of players) {
      if (roomOf.get(id) === code) roomOf.delete(id);
    }
    store(deleteRoom(code), code);
  }

  function store(write: Promise<void>, code: string): void {
    write.catch((err: unknown) => {
      logger.error({ err, code }, "Failed to store a versus room");
    });
  }

  function persist(runtime: Runtime, now: number): void {
    const { room } = runtime;
    const next = signature(room);
    if (next === runtime.saved) {
      store(touchRoom(room.code), room.code);
      return;
    }
    runtime.saved = next;
    store(saveRoom(room, now), room.code);
  }

  function publish({ room }: Runtime, now: number): void {
    // Time based, so a restart from an older snapshot never goes backwards.
    room.version = Math.max(room.version + 1, now);
    for (const player of room.players) {
      if (player.connected) {
        notifier.state(player.id, viewFor(room, player.id, now));
      }
    }
  }

  function schedule(runtime: Runtime, now: number): void {
    const { room } = runtime;
    if (runtime.timer) clearTimeout(runtime.timer);
    runtime.timer = null;
    const due = room.players.flatMap((p) => p.heldUntil ?? []);
    if (room.pausedAt === null && room.clockAt !== null) due.push(room.clockAt);
    if (!isPlaying(room)) due.push(runtime.activeAt + RULES.idleMs);
    if (due.length === 0) return;
    runtime.timer = setTimeout(
      () => {
        enqueue(runtime, async () => {
          if (rooms.get(room.code) !== runtime) return;
          if (isIdle(runtime, Date.now())) {
            close(runtime);
            return;
          }
          advanceClock(room, Date.now());
          commit(runtime);
        }).catch((err: unknown) => {
          logger.error({ err, code: room.code }, "Versus timer failed");
        });
      },
      Math.max(Math.min(...due) - now, 0),
    );
  }

  const isIdle = ({ room, activeAt }: Runtime, now: number): boolean =>
    !isPlaying(room) && now >= activeAt + RULES.idleMs;

  function close(runtime: Runtime): void {
    for (const player of runtime.room.players) {
      if (player.connected) notifier.removed(player.id, "closed");
    }
    destroy(runtime);
  }

  function commit(runtime: Runtime): void {
    const { room } = runtime;
    const now = Date.now();
    settle(room, now);
    // A game that just ended is counted from its end, not from the last guess.
    if (isPlaying(room) || room.phase !== runtime.activePhase) {
      runtime.activeAt = now;
      runtime.activePhase = room.phase;
    }
    if (isAbandoned(room)) {
      destroy(runtime);
      return;
    }
    publish(runtime, now);
    persist(runtime, now);
    schedule(runtime, now);
    if (
      room.phase === "preparing_round" &&
      !room.round &&
      runtime.loading !== roundKey(room)
    ) {
      load(runtime).catch((err: unknown) => {
        logger.error({ err, code: room.code }, "Versus round setup failed");
      });
    }
  }

  function sendAsset(runtime: Runtime, userIds: number[]): void {
    const { current, room } = runtime;
    if (!current || !room.round || current.roundId !== room.round.id) return;
    const payload = {
      roundId: current.roundId,
      mode: room.round.mode,
      asset: current.asset,
    };
    for (const userId of userIds) notifier.asset(userId, payload);
  }

  async function load(runtime: Runtime): Promise<void> {
    const { room } = runtime;
    const key = roundKey(room);
    runtime.loading = key;
    // The room may have moved on while the content was loading.
    const isWanted = () =>
      rooms.get(room.code) === runtime &&
      roundKey(room) === key &&
      room.phase === "preparing_round" &&
      !room.round;
    try {
      const content = await loadContent(room.settings.modes, {
        targets: room.usedTargets,
        answers: room.usedAnswers,
      });
      if (!isWanted()) return;
      const id = randomUUID();
      const { target, asset, mode, pickedId, targetRef } = content;
      attachRound(
        room,
        { id, mode, pickedId, targetRef, answer: target.answer },
        Date.now(),
      );
      runtime.current = { roundId: id, target, asset };
      sendAsset(
        runtime,
        room.players.filter((p) => p.connected).map((p) => p.id),
      );
    } catch (err) {
      logger.error({ err, code: room.code }, "Failed to load a versus round");
      if (!isWanted()) return;
      finish(room, "content_unavailable", Date.now());
    }
    commit(runtime);
  }

  // Rooms restored from Redis have a round but nothing loaded for it yet.
  async function currentTarget(runtime: Runtime, round: Round) {
    if (runtime.current?.roundId === round.id) return runtime.current;
    const target = await loadTarget(round.mode, round.targetRef);
    if (!target) throw new Error("Round target no longer exists");
    runtime.current = {
      roundId: round.id,
      target,
      asset: await target.asset(),
    };
    return runtime.current;
  }

  function resendAsset(runtime: Runtime, userId: number): void {
    const { round } = runtime.room;
    if (!round) return;
    if (runtime.current?.roundId === round.id) {
      sendAsset(runtime, [userId]);
      return;
    }
    currentTarget(runtime, round)
      .then(() => sendAsset(runtime, [userId]))
      .catch((err: unknown) => {
        logger.error({ err, userId }, "Failed to resend a versus round");
      });
  }

  function leaveCurrent(userId: number): void {
    const runtime = lookup(userId);
    if (!runtime) return;
    presence.removePlayer(runtime.room, userId, Date.now(), "left");
    roomOf.delete(userId);
    commit(runtime);
  }

  const roomsFrom = (ip: string): number =>
    [...rooms.values()].filter((runtime) => runtime.creatorIp === ip).length;

  const act = (
    userId: number,
    change: (room: Room, now: number) => void,
    isAction = true,
  ) => {
    const runtime = requireRoom(userId);
    const now = Date.now();
    change(runtime.room, now);
    if (isAction) runtime.activeAt = now;
    commit(runtime);
  };

  return {
    create(user: VersusUser, ip: string | null = null) {
      if (rooms.size >= RULES.maxRooms) throw new VersusError("SERVER_FULL");
      // Connected lobbies never expire, so a few addresses could fill the server.
      if (ip !== null && roomsFrom(ip) >= RULES.maxRoomsPerIp) {
        throw new VersusError("RATE_LIMITED");
      }
      leaveCurrent(user.id);
      let code = randomCode();
      while (rooms.has(code)) code = randomCode();
      const runtime = runtimeFor(newRoom(code, user, Date.now()), ip);
      rooms.set(code, runtime);
      roomOf.set(user.id, code);
      commit(runtime);
      return { roomCode: code };
    },

    // Also how a player gets back in after a disconnect or a refresh.
    join(user: VersusUser, code: string) {
      const runtime = rooms.get(code);
      if (!runtime) throw new VersusError("ROOM_NOT_FOUND");
      const { room } = runtime;
      runtime.activeAt = Date.now();
      if (findPlayer(room, user.id)) {
        presence.reconnect(room, user.id, Date.now());
        roomOf.set(user.id, code);
        commit(runtime);
        resendAsset(runtime, user.id);
      } else {
        lobby.assertJoinable(room);
        leaveCurrent(user.id);
        lobby.join(room, user, Date.now());
        roomOf.set(user.id, code);
        commit(runtime);
      }
      return { roomCode: code };
    },

    leave(userId: number) {
      requireRoom(userId);
      leaveCurrent(userId);
    },

    kick(userId: number, targetId: number) {
      act(userId, (room, now) => {
        lobby.kick(room, userId, targetId, now);
        roomOf.delete(targetId);
        notifier.removed(targetId, "kicked");
      });
    },

    updateSettings(userId: number, change: Partial<VersusSettings>) {
      act(userId, (room, now) =>
        lobby.updateSettings(room, userId, change, now),
      );
    },

    setReady(userId: number, ready: boolean) {
      act(userId, (room) => lobby.setReady(room, userId, ready));
    },

    start(userId: number, force: boolean) {
      act(userId, (room, now) => lobby.startGame(room, userId, force, now));
    },

    resume(userId: number) {
      act(userId, (room, now) => presence.forceResume(room, userId, now));
    },

    returnToLobby(userId: number) {
      act(userId, (room) => lobby.returnToLobby(room, userId));
    },

    roundReady(userId: number, roundId: string) {
      act(userId, (room) => markReady(room, userId, roundId));
    },

    async guess(userId: number, guess: string) {
      const receivedAt = Date.now();
      const runtime = requireRoom(userId);
      const { room } = runtime;
      return enqueue(runtime, async () => {
        const round = checkGuess(room, userId, guess, receivedAt);
        const { target } = await currentTarget(runtime, round);
        const result = await target.evaluate(guess);
        if (!result) throw new VersusError("UNKNOWN_GUESS");
        if (room.round?.id !== round.id) throw new VersusError("ROUND_OVER");
        const correct = result.isCorrect;
        applyGuess(
          room,
          userId,
          { guess, correct, feedback: result.feedback() },
          receivedAt,
          Date.now(),
        );
        commit(runtime);
        return { correct };
      });
    },

    chat(userId: number, text: string) {
      act(userId, (room, now) => addMessage(room, userId, text, now));
    },

    disconnect(userId: number) {
      if (!lookup(userId)) return;
      act(userId, (room, now) => presence.disconnect(room, userId, now), false);
    },

    async restore() {
      for (const { room, savedAt } of await loadRooms()) {
        const runtime = runtimeFor(room);
        presence.disconnectAll(room, savedAt, Date.now());
        rooms.set(room.code, runtime);
        for (const { id } of room.players) roomOf.set(id, room.code);
        commit(runtime);
      }
    },

    close() {
      for (const { timer } of rooms.values()) {
        if (timer) clearTimeout(timer);
      }
      rooms.clear();
      roomOf.clear();
    },
  };
}

export type VersusEngine = ReturnType<typeof createVersusEngine>;

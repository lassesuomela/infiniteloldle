import { randomInt, randomUUID } from "crypto";
import { logger } from "../../configs/logger";
import type {
  VersusRoundAsset,
  VersusRoundStage,
  VersusRoomUpdate,
  VersusSettings,
} from "../../types/versus";
import { VersusError } from "../errors";
import type { LoadedTarget } from "../modes/types";
import type { VersusFeedback } from "../../types/versus";
import {
  MAX_BLUR,
  pictureKey,
  prepareAsset,
  reissue,
  stageBlur,
  type PictureModifiers,
  type PrepareAsset,
  type PreparedAsset,
} from "./assets";
import { addMessage } from "./chat";
import { loadContent, loadTarget, type Content } from "./content";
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
import { createPictureCache, type PictureCache } from "./pictureCache";
import type { RenderJob } from "./renderQueue";
import { isRevealed, nextStageAt, stageFor } from "./reveal";
import { deleteRoom, loadRooms, saveRoom, touchRoom } from "./snapshot";
import { createViewer, isSameView, type ViewPrints } from "./view";

export type { VersusUser } from "./room";

/**
 * Delivers room events to one user. Each call goes to that user's open socket, and
 * nothing is sent to a user who has none.
 */
export type VersusNotifier = {
  state: (userId: number, update: VersusRoomUpdate) => void;
  asset: (userId: number, payload: VersusRoundAsset) => void;
  stage: (userId: number, payload: VersusRoundStage) => void;
  removed: (userId: number, reason: "kicked" | "closed") => void;
};

type PreparedRound = {
  content: Content;
  asset: PreparedAsset | null;
  isCached: boolean;
};

type Runtime = {
  room: Room;
  // Guesses and timers run one at a time, in the order they arrived.
  queue: Promise<unknown>;
  timer: NodeJS.Timeout | null;
  current: {
    roundId: string;
    target: LoadedTarget<VersusFeedback>;
    asset: PreparedAsset | null;
    // The sharpest stage each player has been sent; the sealed one is 0.
    sent: Map<number, number>;
  } | null;
  loading: string | null;
  // The round this room was restored in. Its game stays paused until the round
  // is loaded again.
  restoredRound: string | null;
  reloading: string | null;
  // The next round, prepared while the result screen shows. Null when it failed.
  upcoming: {
    key: string;
    job: RenderJob;
    round: Promise<PreparedRound | null>;
  } | null;
  saved: string;
  // What each connected player's client holds of the room, so a snapshot that
  // would show it nothing new isn't sent and one that does leaves out what it
  // has. `fullAt` is when it was last sent all of it. A player missing here is
  // sent all of it next.
  shown: Map<number, { prints: ViewPrints; fullAt: number }>;
  // Who opened the room. Not stored, so restored rooms don't count against anyone.
  creatorIp: string | null;
  // Last player action, or now while a game runs. A connected lobby would
  // otherwise hold its slot forever.
  activeAt: number;
  activePhase: Room["phase"];
};

const CODE_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

// An image file can be missing or broken, and another pick may well work.
const PICTURE_ATTEMPTS = 5;

const randomCode = (): string =>
  Array.from({ length: 8 }, () =>
    CODE_CHARS.charAt(randomInt(CODE_CHARS.length)),
  ).join("");

const pictureOf = ({
  monochrome,
  flipped,
  blur,
}: VersusSettings): PictureModifiers => ({ monochrome, flipped, blur });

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

/**
 * Creates the in-memory room manager: the rooms, their timers, and what gets sent
 * to whom. The rules live in the sibling modules.
 *
 * Call `restore()` once at startup, `suspend()` before the process exits and
 * `close()` to drop everything. Guesses and timers
 * for a room run one at a time, in arrival order.
 */
export function createVersusEngine(
  notifier: VersusNotifier,
  {
    prepare = prepareAsset,
    pictures = createPictureCache(),
  }: { prepare?: PrepareAsset; pictures?: PictureCache } = {},
) {
  const rooms = new Map<string, Runtime>();
  const roomOf = new Map<number, string>();
  let isSuspended = false;

  const mayResume = ({ room, restoredRound }: Runtime): boolean =>
    !isSuspended &&
    (restoredRound === null || room.round?.id !== restoredRound);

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
    restoredRound: null,
    reloading: null,
    upcoming: null,
    saved: "",
    shown: new Map(),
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
    const { code, players, phase } = runtime.room;
    logger.info(
      { code, phase, players: players.length },
      "Versus room destroyed",
    );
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

  // The prepared picture of the round in play, if it is loaded.
  const assetOf = ({ current, room }: Runtime): PreparedAsset | null =>
    current && current.roundId === room.round?.id ? current.asset : null;

  function publish(runtime: Runtime, now: number): void {
    const { room } = runtime;
    // Time based, so a restart from an older snapshot never goes backwards.
    room.version = Math.max(room.version + 1, now);
    const asset = assetOf(runtime);
    const isOpen = isRevealed(room, now);
    const key =
      asset && isOpen
        ? { id: asset.id, key: asset.key.toString("base64") }
        : null;
    const viewer = createViewer(room, now, key, isOpen);
    const connected = new Set<number>();
    for (const player of room.players) {
      if (!player.connected) continue;
      connected.add(player.id);
      const prints = viewer.prints(player.id);
      const shown = runtime.shown.get(player.id);
      const isDue = !shown || now - shown.fullAt >= RULES.resyncMs;
      // Most of what makes a commit, like a stage coming due or a player
      // loading the round, changes nothing a client shows.
      if (shown && !isDue && isSameView(shown.prints, prints)) continue;
      runtime.shown.set(player.id, {
        prints,
        fullAt: isDue ? now : (shown?.fullAt ?? now),
      });
      notifier.state(
        player.id,
        viewer.update(player.id, isDue ? null : shown.prints),
      );
    }
    // Whoever left or lost their connection starts over when they are back.
    for (const id of runtime.shown.keys()) {
      if (!connected.has(id)) runtime.shown.delete(id);
    }
  }

  function pushStages(runtime: Runtime, now: number): void {
    const { room, current } = runtime;
    const asset = assetOf(runtime);
    if (!asset || !current || !room.round) return;
    for (const player of room.players) {
      // Only players holding this picture's sealed stage can use a sharper one.
      if (!player.connected || !current.sent.has(player.id)) continue;
      const stage = stageFor(room, player.id, now);
      const image = stage === null ? undefined : asset.stages[stage];
      if (
        stage === null ||
        !image ||
        stage <= (current.sent.get(player.id) ?? 0)
      ) {
        continue;
      }
      current.sent.set(player.id, stage);
      notifier.stage(player.id, {
        roundId: room.round.id,
        assetId: asset.id,
        stage,
        blur: stageBlur(stage),
        image: image.toString("base64"),
      });
    }
  }

  function schedule(runtime: Runtime, now: number): void {
    const { room } = runtime;
    if (runtime.timer) clearTimeout(runtime.timer);
    runtime.timer = null;
    const due = room.players.flatMap((p) => p.heldUntil ?? []);
    if (room.pausedAt === null && room.clockAt !== null) due.push(room.clockAt);
    const stageAt = nextStageAt(room, now);
    if (stageAt !== null) due.push(stageAt);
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
          advanceClock(room, Date.now(), mayResume(runtime));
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
    logger.info(
      { code: runtime.room.code, activeAt: runtime.activeAt },
      "Versus room idle, closing",
    );
    for (const player of runtime.room.players) {
      if (player.connected) notifier.removed(player.id, "closed");
    }
    destroy(runtime);
  }

  function commit(runtime: Runtime): void {
    const { room } = runtime;
    const now = Date.now();
    settle(room, now, mayResume(runtime));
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
    pushStages(runtime, now);
    persist(runtime, now);
    schedule(runtime, now);
    prepareUpcoming(runtime);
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
    const { asset } = current;
    const payload: VersusRoundAsset = {
      roundId: current.roundId,
      mode: room.round.mode,
      asset: asset
        ? {
            kind: "sealed",
            id: asset.id,
            stages: asset.stages.length,
            maxBlur: MAX_BLUR,
            ...asset.sealed,
          }
        : { kind: "none" },
    };
    for (const userId of userIds) {
      current.sent.set(userId, 0);
      notifier.asset(userId, payload);
    }
    pushStages(runtime, Date.now());
  }

  async function pictureFor(
    asset: Content["asset"],
    settings: VersusSettings,
    job: RenderJob = { isUrgent: true },
  ): Promise<{ asset: PreparedAsset | null; isCached: boolean }> {
    if (asset.kind === "none") return { asset: null, isCached: false };
    const modifiers = pictureOf(settings);
    const { picture, isHit } = await pictures.get(
      pictureKey(asset.name, modifiers),
      job,
      async () => {
        const made = await prepare(asset, modifiers);
        if (!made) throw new Error("No round picture was made");
        return made;
      },
    );
    return { asset: reissue(picture), isCached: isHit };
  }

  async function prepareRound(
    room: Room,
    job?: RenderJob,
  ): Promise<PreparedRound> {
    let failure: unknown;
    for (let attempt = 0; attempt < PICTURE_ATTEMPTS; attempt++) {
      // Each retry only runs if the picture before it failed.
      // oxlint-disable-next-line no-await-in-loop
      const content = await loadContent(room.settings.modes, {
        targets: room.usedTargets,
        answers: room.usedAnswers,
      });
      try {
        // oxlint-disable-next-line no-await-in-loop
        const picture = await pictureFor(content.asset, room.settings, job);
        return { content, ...picture };
      } catch (err) {
        failure = err;
        logger.warn(
          {
            err,
            mode: content.mode,
            attempt: attempt + 1,
            of: PICTURE_ATTEMPTS,
          },
          "Versus picture failed",
        );
      }
    }
    throw new Error("Could not make a versus picture", { cause: failure });
  }

  // Rendering a picture takes long enough to wait for, and the result screen is
  // time nobody notices. Settings are locked until the game ends.
  function prepareUpcoming(runtime: Runtime): void {
    const { room } = runtime;
    if (!isPlaying(room)) {
      runtime.upcoming = null;
      return;
    }
    const key = roundKey(room);
    if (
      room.phase !== "round_end" ||
      room.roundNumber >= room.settings.rounds ||
      runtime.upcoming?.key === key
    ) {
      return;
    }
    const job: RenderJob = { isUrgent: false };
    logger.debug(
      { code: room.code, roundNumber: room.roundNumber + 1 },
      "Preparing the next versus round early",
    );
    const round = prepareRound(room, job).catch((err: unknown) => {
      logger.warn(
        { err, code: room.code },
        "Failed to prepare a versus round early",
      );
      return null;
    });
    runtime.upcoming = { key, job, round };
  }

  async function load(runtime: Runtime): Promise<void> {
    const { room } = runtime;
    const key = roundKey(room);
    runtime.loading = key;
    const startedAt = Date.now();
    // The room may have moved on while the content was loading.
    const isWanted = () =>
      rooms.get(room.code) === runtime &&
      roundKey(room) === key &&
      room.phase === "preparing_round" &&
      !room.round;
    try {
      const { upcoming } = runtime;
      runtime.upcoming = null;
      if (upcoming) pictures.hurry(upcoming.job);
      const early = upcoming?.key === key ? await upcoming.round : null;
      if (upcoming && !early) {
        logger.debug(
          { code: room.code, isStale: upcoming.key !== key },
          "Versus round prepared early was not usable",
        );
      }
      if (!isWanted()) return;
      const { content, asset, isCached } = early ?? (await prepareRound(room));
      if (!isWanted()) return;
      const id = randomUUID();
      const { target, mode, pickedId, targetRef } = content;
      attachRound(
        room,
        { id, mode, pickedId, targetRef, answer: target.answer },
        Date.now(),
      );
      runtime.current = { roundId: id, target, asset, sent: new Map() };
      logger.info(
        {
          code: room.code,
          roundId: id,
          mode,
          gameNumber: room.gameNumber,
          roundNumber: room.roundNumber,
          hasAsset: asset !== null,
          isCached,
          wasEarly: early !== null,
          loadMs: Date.now() - startedAt,
          cacheBytes: pictures.bytes(),
        },
        "Versus round loaded",
      );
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
  async function reload(runtime: Runtime, round: Round): Promise<void> {
    const { room } = runtime;
    // The room may have moved on while the picture was made.
    const isWanted = () =>
      rooms.get(room.code) === runtime && room.round?.id === round.id;
    runtime.reloading = round.id;
    try {
      const target = await loadTarget(round.mode, round.targetRef);
      if (!target) throw new Error("Round target no longer exists");
      const { asset } = await pictureFor(await target.asset(), room.settings);
      if (!isWanted()) return;
      runtime.current = { roundId: round.id, target, asset, sent: new Map() };
      runtime.restoredRound = null;
      logger.info(
        { code: room.code, roundId: round.id, mode: round.mode },
        "Versus round reloaded after a restart",
      );
      sendAsset(
        runtime,
        room.players.filter((p) => p.connected).map((p) => p.id),
      );
    } catch (err) {
      logger.error({ err, code: room.code }, "Failed to reload a versus round");
      if (!isWanted()) return;
      if (room.phase !== "round_end") {
        finish(room, "content_unavailable", Date.now());
      }
    } finally {
      if (runtime.reloading === round.id) runtime.reloading = null;
    }
    commit(runtime);
  }

  function resendAsset(runtime: Runtime, userId: number): void {
    const { round } = runtime.room;
    if (!round) return;
    if (runtime.current?.roundId === round.id) {
      sendAsset(runtime, [userId]);
      return;
    }
    // A reload sends the round to everyone who is connected by then.
    if (runtime.reloading === round.id) return;
    reload(runtime, round).catch((err: unknown) => {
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
    /**
     * Opens a new room with `user` as host. `ip` is counted against
     * `RULES.maxRoomsPerIp`. Rooms restored after a restart have no `ip`, so they
     * don't count.
     *
     * @throws {VersusError} `SERVER_FULL` or `RATE_LIMITED`.
     */
    create(user: VersusUser, ip: string | null = null) {
      if (rooms.size >= RULES.maxRooms) {
        logger.warn(
          { rooms: rooms.size },
          "Versus room limit reached. Server at capacity.",
        );
        throw new VersusError("SERVER_FULL");
      }
      // Connected lobbies never expire, so a few addresses could fill the server.
      if (ip !== null && roomsFrom(ip) >= RULES.maxRoomsPerIp) {
        logger.warn(
          { userId: user.id, ip },
          "Versus rooms per address limit reached",
        );
        throw new VersusError("RATE_LIMITED");
      }
      leaveCurrent(user.id);
      let code = randomCode();
      while (rooms.has(code)) code = randomCode();
      const runtime = runtimeFor(newRoom(code, user, Date.now()), ip);
      rooms.set(code, runtime);
      roomOf.set(user.id, code);
      logger.info({ userId: user.id, code }, "Versus room created");
      commit(runtime);
      return { roomCode: code };
    },

    /**
     * Joins a room by code. For a player already in the room, this is how they get
     * back in after a disconnect or refresh, and the round is sent again.
     *
     * @throws {VersusError} `ROOM_NOT_FOUND`, or the lobby errors from
     * `lobby.assertJoinable` for a new player.
     */
    join(user: VersusUser, code: string) {
      const runtime = rooms.get(code);
      if (!runtime) throw new VersusError("ROOM_NOT_FOUND");
      const { room } = runtime;
      // Their client may have lost its snapshot without the room noticing.
      runtime.shown.delete(user.id);
      if (findPlayer(room, user.id)) {
        // A member coming back is someone using the room.
        runtime.activeAt = Date.now();
        presence.reconnect(room, user.id, Date.now());
        roomOf.set(user.id, code);
        logger.debug({ userId: user.id, code }, "Versus player reconnected");
        commit(runtime);
        resendAsset(runtime, user.id);
      } else {
        lobby.assertJoinable(room);
        runtime.activeAt = Date.now();
        leaveCurrent(user.id);
        lobby.join(room, user, Date.now());
        roomOf.set(user.id, code);
        logger.info({ userId: user.id, code }, "Versus player joined");
        commit(runtime);
      }
      return { roomCode: code };
    },

    leave(userId: number) {
      const { room } = requireRoom(userId);
      logger.info({ userId, code: room.code }, "Versus player left");
      leaveCurrent(userId);
    },

    kick(userId: number, targetId: number) {
      act(userId, (room, now) => {
        lobby.kick(room, userId, targetId, now);
        roomOf.delete(targetId);
        notifier.removed(targetId, "kicked");
        logger.info(
          { userId, targetId, code: room.code },
          "Versus player kicked",
        );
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
      act(userId, (room, now) => {
        lobby.startGame(room, userId, force, now);
        logger.info(
          { userId, code: room.code, gameNumber: room.gameNumber, force },
          "Versus game started",
        );
      });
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
        const { current } = runtime;
        if (current?.roundId !== round.id) {
          throw new Error("Versus round is not loaded");
        }
        const { target } = current;
        const result = await target.evaluate(guess, {
          simpleResource: room.settings.simpleResource,
        });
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
        logger.debug(
          {
            userId,
            code: room.code,
            roundNumber: room.roundNumber,
            correct,
          },
          "Versus guess evaluated",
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

    /**
     * Loads the rooms saved in Redis. Every player starts disconnected, so
     * presence has to be re-established when they reconnect.
     */
    async restore() {
      const saved = await loadRooms();
      for (const { room, savedAt } of saved) {
        const runtime = runtimeFor(room);
        // The result screen can be shown without the picture.
        if (room.phase !== "round_end") {
          runtime.restoredRound = room.round?.id ?? null;
        }
        presence.disconnectAll(room, savedAt, Date.now());
        rooms.set(room.code, runtime);
        for (const { id } of room.players) roomOf.set(id, room.code);
        commit(runtime);
      }
      logger.info({ rooms: saved.length }, "Restored versus rooms");
    },

    /**
     * Pauses every running game and saves all rooms as they are now, so the next
     * process continues from this moment. Nothing resumes afterwards.
     */
    async suspend() {
      isSuspended = true;
      const now = Date.now();
      await Promise.all(
        [...rooms.values()].map((runtime) => {
          const { room } = runtime;
          if (isPlaying(room)) room.pausedAt ??= now;
          commit(runtime);
          // `commit` skips the write when only guesses changed.
          return saveRoom(room, now);
        }),
      );
      logger.info({ rooms: rooms.size }, "Versus rooms suspended");
    },

    /** How many rooms there are, by what they are doing, and who is connected to them. */
    summary() {
      const all = [...rooms.values()].map(({ room }) => room);
      return {
        players: all.flatMap((room) => room.players.filter((p) => p.connected))
          .length,
        rooms: all.length,
        lobbies: all.filter((room) => room.phase === "lobby").length,
        playing: all.filter(isPlaying).length,
        finished: all.filter((room) => room.phase === "game_end").length,
      };
    },

    close() {
      logger.info({ rooms: rooms.size }, "Versus engine closing");
      for (const { timer } of rooms.values()) {
        if (timer) clearTimeout(timer);
      }
      rooms.clear();
      roomOf.clear();
    },
  };
}

export type VersusEngine = ReturnType<typeof createVersusEngine>;

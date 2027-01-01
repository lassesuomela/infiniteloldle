import type {
  VersusPlayerView,
  VersusRoomUpdate,
  VersusRoomView,
} from "../../types/versus";
import { chatLockedTo, chatLockOf } from "./chat";
import type { Player, Room } from "./room";

const status = (player: Player): VersusPlayerView["status"] => {
  if (player.away) return "away";
  return player.connected ? "connected" : "disconnected";
};

function pauseView(room: Room): VersusRoomView["pause"] {
  if (room.pausedAt === null) return null;
  const waitingFor = room.players.flatMap(({ id, nickname, heldUntil }) =>
    heldUntil === null ? [] : [{ playerId: id, nickname, until: heldUntil }],
  );
  return {
    since: room.pausedAt,
    resumesAt: Math.max(room.pausedAt, ...waitingFor.map((w) => w.until)),
    waitingFor,
  };
}

/**
 * What a player's client holds of the room, as strings that are equal exactly
 * when the pieces are. `room` is everything but the three pieces below, which
 * only change on their own, so a client that holds them needs no copy.
 */
export type ViewPrints = {
  room: string;
  guesses: string;
  chat: string;
  history: string;
};

export const isSameView = (a: ViewPrints, b: ViewPrints): boolean =>
  a.room === b.room &&
  a.guesses === b.guesses &&
  a.chat === b.chat &&
  a.history === b.history;

export type RoomViewer = {
  prints: (userId: number) => ViewPrints;
  /**
   * What to send a player whose client holds `held`: everything the room shows
   * them, except the pieces `held` already has. `null` sends all of it.
   */
  update: (userId: number, held: ViewPrints | null) => VersusRoomUpdate;
};

/**
 * Builds what each player may see of the room as it is now. The parts every
 * player sees are made once, however many players ask. This is where the answer
 * and the sharp picture are filtered out, so a new field here must be checked for
 * what it reveals, and for which of `ViewPrints` it belongs to: a field that
 * isn't in one is never sent again once a client holds the room.
 */
export function createViewer(
  room: Room,
  now: number,
  // Only set once the round has started.
  assetKey: { id: string; key: string } | null = null,
  // Whether the round has started. A round without a picture has no key to show
  // it, but a client still hears when it opens.
  isOpen = assetKey !== null,
): RoomViewer {
  const { round } = room;
  const between = room.phase === "round_end" || room.phase === "game_end";
  const shared = {
    code: room.code,
    phase: room.phase,
    settings: room.settings,
    players: room.players.map((player) => ({
      id: player.id,
      nickname: player.nickname,
      score: player.score,
      isHost: player.id === room.hostId,
      ready: player.ready,
      status: status(player),
      tries: round?.guesses[player.id]?.length ?? 0,
      solvedInMs: round?.solves[player.id]?.elapsedMs ?? null,
    })),
    round: round && {
      id: round.id,
      number: round.number,
      total: room.settings.rounds,
      mode: round.mode,
      startsAt: round.startsAt,
      endsAt: room.settings.timeLimitSec === null ? null : round.endsAt,
      asset: assetKey,
    },
    pause: pauseView(room),
    nextRoundAt:
      room.phase === "round_end" && room.pausedAt === null
        ? room.clockAt
        : null,
    finalStandings: room.finalStandings,
    endReason: room.endReason,
  };
  const history = between ? room.history : [];
  // Players who may see the same chat get the same one.
  const chats = new Map<
    string | undefined,
    { chat: ReturnType<typeof chatLockedTo>; print: string }
  >();
  const chatOf = (userId: number) => {
    const locked = chatLockOf(room, userId);
    let entry = chats.get(locked);
    if (!entry) {
      const chat = chatLockedTo(room, locked);
      entry = { chat, print: JSON.stringify(chat) };
      chats.set(locked, entry);
    }
    return entry;
  };
  const guessesOf = (userId: number) => round?.guesses[userId] ?? [];
  const guessesPrint = (userId: number) =>
    // A round's guesses are only ever added to, so a player's own changed
    // exactly when their count did, or when the round did.
    `${round?.id}:${guessesOf(userId).length}`;
  const answerOf = (userId: number) =>
    round?.solves[userId] ? round.answer : null;
  let roomPrint: string | null = null;
  let historyPrint: string | null = null;
  const prints = (userId: number): ViewPrints => {
    roomPrint ??= JSON.stringify([shared, isOpen]);
    historyPrint ??= JSON.stringify(history);
    return {
      room: `${roomPrint}${JSON.stringify([answerOf(userId), round?.solves[userId]?.points])}`,
      guesses: guessesPrint(userId),
      chat: chatOf(userId).print,
      history: historyPrint,
    };
  };

  return {
    prints,
    update: (userId, held) => {
      const current = prints(userId);
      // Only a client that holds the piece, exactly as it is now, goes without.
      const holds = (piece: "guesses" | "chat" | "history") =>
        held !== null && held[piece] === current[piece];
      const { chat, hiddenChatters } = chatOf(userId).chat;
      return {
        code: shared.code,
        version: room.version,
        serverNow: now,
        phase: shared.phase,
        settings: shared.settings,
        players: shared.players,
        round: shared.round,
        pause: shared.pause,
        me: {
          id: userId,
          ...(holds("guesses") ? {} : { guesses: guessesOf(userId) }),
          answer: answerOf(userId),
          points: round?.solves[userId]?.points ?? null,
        },
        nextRoundAt: shared.nextRoundAt,
        ...(holds("history") ? {} : { history }),
        finalStandings: shared.finalStandings,
        endReason: shared.endReason,
        ...(holds("chat") ? {} : { chat, hiddenChatters }),
      };
    },
  };
}

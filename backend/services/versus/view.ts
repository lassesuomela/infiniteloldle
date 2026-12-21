import type { VersusRoomView } from "../../types/versus";
import { chatFor } from "./chat";
import { standings, type Player, type Room } from "./room";

const status = (player: Player) => {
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
 * Builds everything one player may see of the room. This is where the answer and
 * the sharp picture are filtered out, so a new field here must be checked for
 * what it reveals.
 */
export function viewFor(
  room: Room,
  userId: number,
  now: number,
  // Only set once the round has started.
  assetKey: { id: string; key: string } | null = null,
): VersusRoomView {
  const { round } = room;
  const players =
    room.phase === "game_end" ? standings(room.players) : room.players;
  const between = room.phase === "round_end" || room.phase === "game_end";
  return {
    code: room.code,
    version: room.version,
    serverNow: now,
    phase: room.phase,
    settings: room.settings,
    players: players.map((player) => ({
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
    me: {
      id: userId,
      guesses: round?.guesses[userId] ?? [],
      answer: round?.solves[userId] ? round.answer : null,
      points: round?.solves[userId]?.points ?? null,
    },
    nextRoundAt:
      room.phase === "round_end" && room.pausedAt === null
        ? room.clockAt
        : null,
    history: between ? room.history : [],
    endReason: room.endReason,
    ...chatFor(room, userId),
  };
}

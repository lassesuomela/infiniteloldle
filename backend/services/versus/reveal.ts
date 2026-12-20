import { STAGES } from "./assets";
import type { Room } from "./room";

// The picture is sharp after this share of the time limit.
const SHARP_AT = 0.75;
// The pace of a round without a time limit.
const UNLIMITED_SEC = 90;
const LAST = STAGES - 1;

// Whole milliseconds, so a stage time divided back gives its exact stage and
// a timer can't fire a hair early and loop.
export const stageMs = (room: Room): number =>
  Math.ceil(
    (SHARP_AT * (room.settings.timeLimitSec ?? UNLIMITED_SEC) * 1000) / LAST,
  );

// Pauses don't count: the round's times only move forward when one ends.
const roundNow = (room: Room, now: number): number => room.pausedAt ?? now;

export function isRevealed(room: Room, now: number): boolean {
  const { round } = room;
  if (!round || round.startsAt === null) return false;
  if (room.phase === "round_end") return true;
  return room.phase === "in_round" && roundNow(room, now) >= round.startsAt;
}

export function stageFor(
  room: Room,
  userId: number,
  now: number,
): number | null {
  const { round } = room;
  if (!round || round.startsAt === null || !isRevealed(room, now)) return null;
  if (room.phase === "round_end" || round.solves[userId]) return LAST;
  const elapsed = roundNow(room, now) - round.startsAt;
  // One ahead of the stage that is due, so the client can blur down to it.
  return Math.min(Math.floor(elapsed / stageMs(room)) + 1, LAST);
}

// When the room next has to publish: the key at startsAt, then each stage.
export function nextStageAt(room: Room, now: number): number | null {
  const { round } = room;
  if (
    room.phase !== "in_round" ||
    room.pausedAt !== null ||
    !round ||
    round.startsAt === null
  ) {
    return null;
  }
  if (now < round.startsAt) return round.startsAt;
  const due = Math.floor((now - round.startsAt) / stageMs(room));
  return due + 1 >= LAST ? null : round.startsAt + (due + 1) * stageMs(room);
}

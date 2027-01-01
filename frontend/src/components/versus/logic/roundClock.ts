import type { VersusPause } from "../../../types/versus";

// The server shifts the round's times forward only when a pause ends.
export const roundNow = (
  pause: VersusPause | null,
  serverNow: number,
): number => pause?.since ?? serverNow;

export const remainingMs = (
  endsAt: number | null,
  now: number,
): number | null => (endsAt === null ? null : Math.max(endsAt - now, 0));

export const secondsUntil = (at: number, now: number): number =>
  Math.max(Math.ceil((at - now) / 1000), 0);

export function formatClock(ms: number): string {
  const seconds = Math.ceil(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

// The server's pace: sharp after three quarters of the limit, or of 90 s.
// How long the server holds a dropped player's seat: RULES.holdMs and
// RULES.lobbyHoldMs there.
export const GAME_HOLD_MS = 30_000;
export const LOBBY_HOLD_MS = 300_000;

// Mirrors RULES.minPlayers on the server.
export const MIN_PLAYERS = 2;

const SHARP_AT = 0.75;
const UNLIMITED_SEC = 90;

// 0 is fully blurred, 1 is sharp.
export function sharpness(
  startsAt: number | null,
  timeLimitSec: number | null,
  now: number,
): number {
  if (startsAt === null) return 0;
  const sharpAfter = SHARP_AT * (timeLimitSec ?? UNLIMITED_SEC) * 1000;
  return Math.min(Math.max((now - startsAt) / sharpAfter, 0), 1);
}

// The blur to add to a picture that already has `has`, so it looks blurred
// by `target`. Gaussian blurs add up in squares.
export const extraBlur = (target: number, has: number): number =>
  Math.sqrt(Math.max(target ** 2 - has ** 2, 0));

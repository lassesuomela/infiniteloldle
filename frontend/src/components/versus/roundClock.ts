import type { VersusPause } from "../../types/versus";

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

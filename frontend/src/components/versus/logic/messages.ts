import type {
  VersusChatEntry,
  VersusErrorCode,
  VersusFailure,
  VersusMode,
  VersusSettingChange,
  VersusBlur,
  VersusScoring,
} from "../../../types/versus";
import { formatClock, GAME_HOLD_MS, LOBBY_HOLD_MS } from "./roundClock";

export const MODE_NAMES: Record<VersusMode, string> = {
  champion: "Champion",
  splash: "Splash",
  ability: "Ability",
  item: "Item",
  oldItem: "Legacy item",
};

export const MODE_TITLES: Record<VersusMode, string> = {
  ...MODE_NAMES,
  splash: "Splash art",
};

export const MODE_DESCRIPTIONS: Record<VersusMode, string> = {
  champion: "Name the champion. Each guess shows which traits match.",
  splash:
    "Name the champion from their splash art. The picture sharpens over time.",
  ability: "Name the champion with this ability. The icon sharpens over time.",
  item: "Name the item from its icon. The icon sharpens over time.",
  oldItem: "Name the removed item from its icon. The icon sharpens over time.",
};

const UNEXPECTED = "Something went wrong. Try again.";

export function joinMessage(failure: VersusFailure): string {
  switch (failure.error) {
    case "ROOM_NOT_FOUND":
      return "Room not found. Check the code, or ask the host for a new link.";
    case "ROOM_FULL":
      return `This room is full (${failure.players}/${failure.maxPlayers}). Ask the host to raise the player limit, or wait for a spot.`;
    case "GAME_IN_PROGRESS":
      return "That game has already started. Wait for it to end, or ask the host for a new room.";
    case "SERVER_FULL":
      return "The server has no room for another lobby. Try again in a few minutes.";
    case "RATE_LIMITED":
      return "Too many attempts. Wait a moment and try again.";
    default:
      return UNEXPECTED;
  }
}

// The server counts the lobbies open from one address, so waiting alone may
// not help.
export const createMessage = (failure: VersusFailure): string =>
  failure.error === "RATE_LIMITED"
    ? "Too many lobbies were opened from your network. Leave one that is open, or try again in a few minutes."
    : joinMessage(failure);

const GUESS_ERRORS: Partial<Record<VersusErrorCode, string>> = {
  ALREADY_GUESSED: "You already guessed that.",
  UNKNOWN_GUESS: "Nothing found with that name.",
  ROUND_OVER: "The round is over.",
  PAUSED: "The game is paused.",
  NOT_STARTED: "The round hasn't started yet.",
  ALREADY_SOLVED: "You already solved it.",
  RATE_LIMITED: "Slow down a little.",
};

export const guessMessage = (code: VersusErrorCode): string =>
  GUESS_ERRORS[code] ?? UNEXPECTED;

export const chatMessage = (code: VersusErrorCode): string =>
  code === "RATE_LIMITED" ? "Too many messages. Wait a moment." : UNEXPECTED;

const ACTION_ERRORS: Partial<Record<VersusErrorCode, string>> = {
  NOT_ENOUGH_PLAYERS: "Needs at least 2 players.",
  NOT_ALL_READY: "Not everyone is ready.",
  SPEED_NEEDS_TIME_LIMIT: "Speed scoring needs a time limit.",
  TOO_MANY_PLAYERS: "There are already more players than that.",
  NOT_HOST: "Only the host can do that.",
  RATE_LIMITED: "Slow down a little.",
};

export const actionMessage = (code: VersusErrorCode): string =>
  ACTION_ERRORS[code] ?? UNEXPECTED;

export const SCORING_NAMES: Record<VersusScoring, string> = {
  first: "First correct wins",
  speed: "Speed scoring",
};

export const SCORING_TEXTS: Record<VersusScoring, string> = {
  first: "1 point to the first solver. The round ends on that guess.",
  speed:
    "Everyone who solves in time scores: 100 points for an instant solve, falling to 20 at the time limit.",
};

export const BLUR_NAMES: Record<VersusBlur, string> = {
  smooth: "Smooth",
  blocky: "Blocky",
};

export const MODIFIER_NAMES = {
  monochrome: "monochrome",
  flipped: "flipped",
  simpleResource: "simplified resource",
} as const;

export const limitLabel = (limit: number | null): string =>
  limit === null ? "Off" : `${limit} s`;

function settingLine(change: VersusSettingChange): string {
  const changed = (
    what: string,
    before: string | number,
    after: string | number,
  ) => `Host changed ${what} from ${before} to ${after}`;
  switch (change.setting) {
    case "maxPlayers":
      return changed("max players", change.before, change.after);
    case "rounds":
      return changed("rounds", change.before, change.after);
    case "timeLimitSec":
      return changed(
        "the time limit",
        limitLabel(change.before),
        limitLabel(change.after),
      );
    case "scoring":
      return changed(
        "scoring",
        SCORING_NAMES[change.before],
        SCORING_NAMES[change.after],
      );
    case "monochrome":
    case "flipped":
    case "simpleResource":
      return `Host turned ${MODIFIER_NAMES[change.setting]} ${change.after ? "on" : "off"}`;
    case "blur":
      return changed(
        "the blur style",
        BLUR_NAMES[change.before],
        BLUR_NAMES[change.after],
      );
    case "modes": {
      // A list reads badly before and after, so say what came and went.
      const { before, after } = change;
      const names = (modes: VersusMode[]) =>
        joinNames(modes.map((mode) => MODE_NAMES[mode]));
      const added = after.filter((mode) => !before.includes(mode));
      const removed = before.filter((mode) => !after.includes(mode));
      const parts = [
        added.length > 0 && `added ${names(added)}`,
        removed.length > 0 && `removed ${names(removed)}`,
      ];
      return `Host ${parts.filter(Boolean).join(" and ")}`;
    }
  }
}

export function systemLine(
  entry: Extract<VersusChatEntry, { kind: "system" }>,
): string {
  const { nickname: who, round } = entry;
  switch (entry.event) {
    case "joined":
      return `${who} joined the room`;
    case "left":
      return `${who} left the room`;
    case "kicked":
      return `${who} was removed from the room`;
    case "host_changed":
      return `${who} is now the host`;
    case "settings_changed":
      return entry.change
        ? settingLine(entry.change)
        : "Host changed the settings";
    case "round_started":
      return `Round ${round} started`;
    case "solved":
      return `${who} solved round ${round}`;
    case "time_up":
      return `Time ran out on round ${round}`;
    case "disconnected":
      return `${who} lost connection`;
    case "reconnected":
      return `${who} reconnected`;
  }
}

export function joinNames(names: string[]): string {
  const last = names[names.length - 1] ?? "";
  return names.length < 2
    ? last
    : `${names.slice(0, -1).join(", ")} and ${last}`;
}

export const roundCount = (count: number): string =>
  `${count} ${count === 1 ? "round" : "rounds"}`;

export const tries = (count: number): string =>
  `${count} ${count === 1 ? "try" : "tries"}`;

// Time taken is rounded down, unlike a countdown.
export const elapsedSeconds = (ms: number): number => Math.floor(ms / 1000);

export type ReconnectContext = {
  stage: "lobby" | "playing" | "over";
  // Back online, waiting for the room to answer.
  isRejoining: boolean;
  // Time since the connection dropped, by this client's clock.
  elapsedMs: number;
};

// What a player who dropped out can count on, which changes as the server's
// hold on their seat runs out.
export function reconnectMessage({
  stage,
  isRejoining,
  elapsedMs,
}: ReconnectContext): string {
  if (isRejoining) return "You're back online. Getting you back into the room…";
  if (stage === "over") {
    return "Your connection dropped. Getting you back to the results.";
  }
  if (stage === "lobby") {
    const left = LOBBY_HOLD_MS - elapsedMs;
    return left > 0
      ? `Your connection dropped. Your spot in the lobby is held for ${formatClock(left)}.`
      : "Your connection has been gone for a while, so your spot may be taken. We'll keep trying.";
  }
  const left = GAME_HOLD_MS - elapsedMs;
  return left > 0
    ? `Your connection dropped. The game can pause for everyone for up to ${Math.ceil(left / 1000)} s while you reconnect.`
    : "You've been offline for a while. The game goes on without you, or ends if only one player is left. You rejoin the room as soon as you're back.";
}

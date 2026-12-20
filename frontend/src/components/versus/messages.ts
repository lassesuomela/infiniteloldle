import type {
  VersusChatEntry,
  VersusErrorCode,
  VersusFailure,
  VersusMode,
} from "../../types/versus";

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
    "Name the champion from their splash art. The picture sharpens over time, the same for everyone.",
  ability:
    "Name the champion with this ability. The icon sharpens over time, the same for everyone.",
  item: "Name the item from its icon. The icon sharpens over time, the same for everyone.",
  oldItem:
    "Name the removed item from its icon. The icon sharpens over time, the same for everyone.",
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
      return "Host changed the settings";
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

export const tries = (count: number): string =>
  `${count} ${count === 1 ? "try" : "tries"}`;

// Time taken is rounded down, unlike a countdown.
export const elapsedSeconds = (ms: number): number => Math.floor(ms / 1000);

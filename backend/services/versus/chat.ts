import type {
  VersusChatEntry,
  VersusSettingChange,
  VersusSystemEvent,
} from "../../types/versus";
import { getPlayer, RULES, type Room, type StoredChatEntry } from "./room";

function append(room: Room, entry: StoredChatEntry): void {
  room.chat.push(entry);
  room.chat.splice(0, room.chat.length - RULES.chatHistory);
}

/** Adds a system message to the chat. The chat keeps only the newest `RULES.chatHistory` entries. */
export function announce(
  room: Room,
  now: number,
  event: VersusSystemEvent,
  nickname: string | null = null,
): void {
  append(room, {
    id: ++room.chatSeq,
    at: now,
    kind: "system",
    event,
    nickname,
    round: room.roundNumber || null,
    hiddenIn: null,
  });
}

const comparable = (value: unknown): string =>
  JSON.stringify(
    Array.isArray(value)
      ? value.map(String).sort((a, b) => a.localeCompare(b))
      : value,
  );

/**
 * Adds a settings change to the chat. Consecutive changes to the same setting
 * merge into one entry, so dragging a slider reads as one change. A merge that
 * ends where it started removes the entry.
 */
export function announceSetting(
  room: Room,
  now: number,
  change: VersusSettingChange,
): void {
  if (comparable(change.before) === comparable(change.after)) return;
  const last = room.chat[room.chat.length - 1];
  const earlier =
    last?.kind === "system" && last.change?.setting === change.setting
      ? last.change
      : null;
  if (earlier) room.chat.pop();
  const before = earlier ? earlier.before : change.before;
  if (comparable(before) === comparable(change.after)) return;
  append(room, {
    id: ++room.chatSeq,
    at: now,
    kind: "system",
    event: "settings_changed",
    nickname: null,
    round: null,
    hiddenIn: null,
    change: { ...change, before } as VersusSettingChange,
  });
}

/**
 * Adds a player message. A solver's message is hidden from players still solving
 * until the round ends, because it could give the answer away.
 */
export function addMessage(
  room: Room,
  userId: number,
  text: string,
  now: number,
): void {
  const { nickname } = getPlayer(room, userId);
  // A solver could give the answer away, so their messages wait for the round to end.
  const solved =
    room.phase === "in_round" && room.round?.solves[userId] !== undefined;
  append(room, {
    id: ++room.chatSeq,
    at: now,
    kind: "message",
    playerId: userId,
    nickname,
    text,
    hiddenIn: solved ? (room.round?.id ?? null) : null,
  });
}

/**
 * The round whose solvers' messages a viewer may not see yet: theirs, while they
 * are still solving it. Viewers with the same lock see the same chat.
 */
export const chatLockOf = (room: Room, viewerId: number): string | undefined =>
  room.phase === "in_round" && room.round?.solves[viewerId] === undefined
    ? room.round?.id
    : undefined;

/**
 * The chat for viewers with this lock. Messages hidden from them are removed, and
 * the nicknames of their authors are listed in `hiddenChatters`.
 */
export function chatLockedTo(room: Room, locked: string | undefined) {
  const chat: VersusChatEntry[] = [];
  const hidden = new Set<string>();
  for (const { hiddenIn, ...entry } of room.chat) {
    if (hiddenIn === null || hiddenIn !== locked) {
      chat.push(entry);
    } else if (entry.kind === "message") {
      hidden.add(entry.nickname);
    }
  }
  return { chat, hiddenChatters: [...hidden] };
}

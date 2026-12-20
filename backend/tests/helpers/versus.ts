import { VersusError } from "../../services/errors";
import type { Content } from "../../services/versus/content";
import {
  createVersusEngine,
  type VersusEngine,
} from "../../services/versus/engine";
import { RULES } from "../../services/versus/room";
import type {
  VersusErrorCode,
  VersusRoomView,
  VersusRoundAsset,
  VersusSettings,
} from "../../types/versus";

export const user = (id: number) => ({ id, nickname: `Player${id}` });

export const answerName = (n: number) => `Answer${n}`;

// Guessing "Nobody" is an unknown name.
export const fakeTarget = (n: number): Content["target"] => ({
  answer: { name: answerName(n), key: `Key${n}`, title: `Title${n}` },
  asset: async () => ({ kind: "image", base64: `image${n}` }),
  evaluate: async (guess) =>
    guess === "Nobody"
      ? null
      : {
          isCorrect: guess === answerName(n),
          targetId: n,
          guessId: guess.length,
          solvedId: n,
          log: {},
          feedback: () => ({ championKey: guess, name: guess }),
        },
});

export const fakeContent = (n: number): Content => ({
  mode: "splash",
  pickedId: n,
  targetRef: n,
  target: fakeTarget(n),
  asset: { kind: "image", base64: `image${n}` },
});

export function createHarness() {
  const views = new Map<number, VersusRoomView>();
  const sent: { userId: number; view: VersusRoomView }[] = [];
  const assets: { userId: number; payload: VersusRoundAsset }[] = [];
  const removed: { userId: number; reason: string }[] = [];
  const engine: VersusEngine = createVersusEngine({
    state: (userId, view) => {
      views.set(userId, view);
      sent.push({ userId, view });
    },
    asset: (userId, payload) => assets.push({ userId, payload }),
    removed: (userId, reason) => removed.push({ userId, reason }),
  });
  const view = (userId: number): VersusRoomView => {
    const latest = views.get(userId);
    if (!latest) throw new Error(`No view for player ${userId}`);
    return latest;
  };
  return { engine, view, sent, assets, removed };
}

export type Harness = ReturnType<typeof createHarness>;

export const advance = (ms: number) => jest.advanceTimersByTimeAsync(ms);

export function lobby(
  h: Harness,
  players: number,
  settings: Partial<VersusSettings> = {},
): string {
  const { roomCode } = h.engine.create(user(1));
  for (let id = 2; id <= players; id++) h.engine.join(user(id), roomCode);
  h.engine.updateSettings(1, settings);
  return roomCode;
}

// Starts a game and runs it to the point where guessing is open.
export async function playing(
  h: Harness,
  players: number,
  settings: Partial<VersusSettings> = {},
): Promise<string> {
  const code = lobby(h, players, settings);
  h.engine.start(1, true);
  await openRound(h, players);
  return code;
}

export async function openRound(h: Harness, players: number): Promise<void> {
  await advance(0);
  const id = h.view(1).round?.id ?? "";
  for (let player = 1; player <= players; player++) {
    h.engine.roundReady(player, id);
  }
  await advance(RULES.countdownMs);
}

export function errorCode(action: () => unknown): VersusErrorCode | null {
  try {
    action();
  } catch (error) {
    if (error instanceof VersusError) return error.code;
    throw error;
  }
  return null;
}

export const rejection = (
  action: Promise<unknown>,
): Promise<VersusErrorCode | null> =>
  action.then(
    () => null,
    (error: unknown) => {
      if (error instanceof VersusError) return error.code;
      throw error;
    },
  );

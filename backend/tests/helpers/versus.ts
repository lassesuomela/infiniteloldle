import { VersusError } from "../../services/errors";
import {
  sealStages,
  STAGES,
  type PrepareAsset,
} from "../../services/versus/assets";
import type { Content } from "../../services/versus/content";
import {
  createVersusEngine,
  type VersusEngine,
} from "../../services/versus/engine";
import { RULES } from "../../services/versus/room";
import { applyUpdate, overTheWire } from "./versusClient";
import type {
  VersusErrorCode,
  VersusRoomUpdate,
  VersusRoomView,
  VersusRoundAsset,
  VersusRoundStage,
  VersusSettings,
} from "../../types/versus";

export const user = (id: number) => ({ id, nickname: `Player${id}` });

export const answerName = (n: number) => `Answer${n}`;

// A real 48x32 WebP, for tests that run the real asset preparation.
export const TEST_WEBP = Buffer.from(
  "UklGRtgDAABXRUJQVlA4IMwDAABQEACdASowACAAAoBCJbACdMoS4lUB+tUAraXoA/8u6A3AG8AbwV/ad4A0wVgLmXADOA2QVoMsD6Z/qF0Af2vwBvkH8l/uXuAfjj/gex5+9/sn5gvyD+u/sR8AH8y/rPoUeon9Evv/+g/9Ffv/MXR2cM1gZZIcgv8mhFsVW3cadtWUxeBdKSYDyBAAAP05ObfY7NG3mteNZSsrIE5lUP22mB99RuHts9ag/uTL27ADy7J6Go+M76huUafJmA5akJzv05OC9QvSrtxzpKnUmLAzoqao5jyRwMDaAo7f91Bt5HqC4pBwEPATJ7fSG4ht+lwDL2FPoUxA/LlK4fNFm+Cl0nSbK68UPplKmDZjzPpHfvxjxc3YMJfZD63UT5GGT0ORWznffEqMVpauIwWbPX43rTxb6Z2K2Ghjg11vIHNCmrB8qBzKQdhUYsqV27DF3raCG/0DuoP/TGs98SElVDW0Rdzia+kljx/kG0Duaux1hn22Z8ZqUpWfyky5Ub4Bxq5a86uWV9oCx/uVvTssBLzhu9j/fpdnKb7pisT334pHZCqDwVhBrHTxriSpoLFlMI7JqkXJrCZ2oJNwH8MLUTDFHfC0+RZuNLNP1IeUqjI1cUA7Tf7LuCHBEHv3C7Kqb+d20wZPJa2nEYbxKzLiJ9lFJldWNubJVw30q5NQkqcLjGKjVQOOZFocpWJA9NiaQ/5KkcV7/ZBW7N7LTHQd9rCSkPWVfVN1XFZij37ULyHC2ZdRSIBekPKVRlb61Vfa+W8u+57L+PC+/AGxgUYMontck5jarjL+o//OjhvTAB4c+wKXoyAgdYbdhQUKdGcpJLhxocpWJA9NYvKC9uKXxxgcNR81FrnMkkwuBIpwPi3DWUnQgZQLMn1RSHoc+8bY82gqskZbkAhuXIjxb0/fQbz/2PQ7DZjXd0N9DvOfRPNFhpSX6CfO3MJkcCQz6fqAxsun4wnz/sxSouwpy4BgTXh05BewMcGR8MwJdAjfVu017kxCTs1/ap8Yn1LpeGWfMVhkPiaRl5IewTT9oGUerkxCENzevlC4XPQA9HpulXblt1EzXBdwEV7TxzPe8SQu3fFkmuF89HRhGbA0moqQbUpbXSThVERUTUJGsQZwOmfP/QLQTTKAZALDChLb9XHoBaBW1D54vz0lxTSBASc7u+r84h/0nyygUzXB78RD8BAxd0FyLvsB5bbbDUFMQ9qFaErxC2AV79orONOYN3d33ZSvbWMXJV9/cTCz+ACWiCdA4b5Y95KhJVUpdmQ1jwvWYbtFeDVPuWlNqQAAAAA=",
  "base64",
);

// Real sealing without sharp: sharp finishes on its own threads, which fake
// timers can't wait for.
export const fakePrepare: PrepareAsset = async (asset) =>
  asset.kind === "none"
    ? null
    : sealStages(
        Array.from({ length: STAGES }, (_, stage) =>
          Buffer.from(`stage${stage}`),
        ),
      );

const fakeImage = (n: number): Content["asset"] => ({
  kind: "image",
  name: `art/${n}`,
  read: async () => TEST_WEBP,
});

// Guessing "Nobody" is an unknown name.
export const fakeTarget = (n: number): Content["target"] => ({
  answer: { name: answerName(n), key: `Key${n}`, title: `Title${n}` },
  asset: async () => fakeImage(n),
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
  asset: fakeImage(n),
});

export function createHarness(prepare: PrepareAsset = fakePrepare) {
  const views = new Map<number, VersusRoomView>();
  const sent: { userId: number; update: VersusRoomUpdate }[] = [];
  const assets: { userId: number; payload: VersusRoundAsset }[] = [];
  const stages: { userId: number; payload: VersusRoundStage }[] = [];
  const removed: { userId: number; reason: string }[] = [];
  const engine: VersusEngine = createVersusEngine(
    {
      state: (userId, update) => {
        const received = overTheWire(update);
        views.set(userId, applyUpdate(views.get(userId), received));
        sent.push({ userId, update: received });
      },
      asset: (userId, payload) => assets.push({ userId, payload }),
      stage: (userId, payload) => stages.push({ userId, payload }),
      removed: (userId, reason) => removed.push({ userId, reason }),
    },
    { prepare },
  );
  const view = (userId: number): VersusRoomView => {
    const latest = views.get(userId);
    if (!latest) throw new Error(`No view for player ${userId}`);
    return latest;
  };
  return { engine, view, sent, assets, stages, removed };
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

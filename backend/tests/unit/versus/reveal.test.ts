import { createDecipheriv } from "crypto";
import { MAX_BLUR, stageBlur, STAGES } from "../../../services/versus/assets";
import { loadContent } from "../../../services/versus/content";
import { RULES } from "../../../services/versus/room";
import type { VersusRoundAsset } from "../../../types/versus";
import {
  advance,
  answerName,
  createHarness,
  fakeContent,
  fakePrepare,
  lobby,
  playing,
  user,
  type Harness,
} from "../../helpers/versus";

jest.mock("../../../cache/cache");
jest.mock("../../../services/versus/content");

const LAST = STAGES - 1;
// 75 % of a 60 s limit over 23 steps, rounded up to a whole millisecond.
const STAGE_MS = 1957;
const upTo = (stage: number) =>
  Array.from({ length: stage }, (_, index) => index + 1);
const SETTINGS = { timeLimitSec: 60 } as const;

let h: Harness;

beforeEach(() => {
  jest.useFakeTimers();
  let n = 0;
  jest.mocked(loadContent).mockClear();
  jest.mocked(loadContent).mockImplementation(async () => fakeContent(++n));
  h = createHarness();
});

afterEach(() => {
  h.engine.close();
  jest.useRealTimers();
});

const roundId = () => h.view(1).round?.id;

const stagesOf = (userId: number) =>
  h.stages
    .filter((s) => s.userId === userId && s.payload.roundId === roundId())
    .map((s) => s.payload.stage);

function sealedFor(userId: number) {
  const asset = h.assets.filter((a) => a.userId === userId).at(-1)
    ?.payload.asset;
  if (asset?.kind !== "sealed") throw new Error("No sealed asset");
  return asset;
}

function open(
  sealed: Extract<VersusRoundAsset["asset"], { kind: "sealed" }>,
  key: string,
): string {
  const data = Buffer.from(sealed.data, "base64");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    Buffer.from(key, "base64"),
    Buffer.from(sealed.iv, "base64"),
  );
  decipher.setAuthTag(data.subarray(-16));
  return Buffer.concat([
    decipher.update(data.subarray(0, -16)),
    decipher.final(),
  ]).toString();
}

describe("the round picture", () => {
  it("is sealed before the round, and its key comes at startsAt", async () => {
    lobby(h, 2, SETTINGS);
    h.engine.start(1, true);
    await advance(0);
    const sealed = sealedFor(1);
    expect(sealed).toMatchObject({
      kind: "sealed",
      stages: STAGES,
      maxBlur: MAX_BLUR,
    });
    expect(JSON.stringify(h.assets)).not.toMatch(/base64|itemId|stage0/);

    h.engine.roundReady(1, roundId() ?? "");
    h.engine.roundReady(2, roundId() ?? "");
    await advance(RULES.countdownMs - 1);
    expect(h.view(1).round?.asset).toBeNull();
    expect(h.stages).toEqual([]);
    await advance(1);

    const asset = h.view(2).round?.asset;
    expect(asset?.id).toBe(sealed.id);
    expect(open(sealed, asset?.key ?? "")).toBe("stage0");
  });

  it("sends each stage one step before it is due, never earlier", async () => {
    await playing(h, 2, SETTINGS);

    expect(stagesOf(1)).toEqual([1]);
    expect(stagesOf(2)).toEqual([1]);
    const first = h.stages[0]?.payload;
    expect(first).toMatchObject({
      assetId: sealedFor(1).id,
      stage: 1,
      blur: stageBlur(1),
    });
    expect(Buffer.from(first?.image ?? "", "base64").toString()).toBe("stage1");

    await advance(STAGE_MS - 1);
    expect(stagesOf(1)).toEqual([1]);
    await advance(1);
    expect(stagesOf(1)).toEqual([1, 2]);

    await advance(STAGE_MS * (LAST - 2));
    expect(stagesOf(1)).toEqual(upTo(LAST));
    await advance(STAGE_MS * 3);
    expect(stagesOf(1)).toEqual(upTo(LAST));
  });

  it("stops while the game is paused", async () => {
    const code = await playing(h, 3, SETTINGS);
    await advance(STAGE_MS);
    h.engine.disconnect(3);

    await advance(20_000);
    expect(stagesOf(1)).toEqual([1, 2]);
    h.engine.join(user(3), code);

    await advance(STAGE_MS - 1);
    expect(stagesOf(1)).toEqual([1, 2]);
    await advance(1);
    expect(stagesOf(1)).toEqual([1, 2, 3]);
  });

  it("goes sharp at once for a solver, and only for them", async () => {
    await playing(h, 2, { ...SETTINGS, scoring: "speed" });

    await h.engine.guess(1, answerName(1));

    expect(stagesOf(1)).toEqual([1, LAST]);
    expect(stagesOf(2)).toEqual([1]);
  });

  it("goes sharp for everyone when the round ends", async () => {
    await playing(h, 2, SETTINGS);

    await h.engine.guess(1, answerName(1));

    expect(h.view(2).phase).toBe("round_end");
    expect(stagesOf(2)).toEqual([1, LAST]);
    expect(h.view(2).round?.asset).not.toBeNull();
  });

  it("is sent again to a player who comes back, with the stage now due", async () => {
    const code = await playing(h, 2, SETTINGS);
    await advance(STAGE_MS * 3);
    h.engine.disconnect(2);

    h.engine.join(user(2), code);
    await advance(0);

    expect(h.assets.filter((a) => a.userId === 2)).toHaveLength(2);
    expect(stagesOf(2)).toEqual([1, 2, 3, 4, 4]);
  });

  it("has no key or stages in a round without a picture", async () => {
    jest.mocked(loadContent).mockImplementationOnce(async () => ({
      ...fakeContent(1),
      mode: "champion",
      asset: { kind: "none" },
    }));

    await playing(h, 2, SETTINGS);
    await advance(STAGE_MS * 2);

    expect(h.assets[0]?.payload.asset).toEqual({ kind: "none" });
    expect(h.view(1).round?.asset).toBeNull();
    expect(h.stages).toEqual([]);
  });
});

describe("the next round's picture", () => {
  // Rounds take 15 s to follow each other; the picture is wanted at once then.
  const solveRound = (n: number) => h.engine.guess(1, answerName(n));
  const TWO_ROUNDS = { ...SETTINGS, rounds: 2 };

  it("is prepared on the result screen and sent when the round is due", async () => {
    await playing(h, 2, TWO_ROUNDS);
    expect(loadContent).toHaveBeenCalledTimes(1);

    await solveRound(1);
    await advance(0);
    expect(loadContent).toHaveBeenCalledTimes(2);
    expect(jest.mocked(loadContent).mock.lastCall?.[1].answers).toEqual([
      answerName(1),
    ]);
    // Nothing about it leaves the server before its round.
    expect(h.assets).toHaveLength(2);
    expect(JSON.stringify(h.view(1))).not.toContain(answerName(2));

    await advance(RULES.nextRoundMs);
    expect(loadContent).toHaveBeenCalledTimes(2);
    expect(h.view(1).round?.number).toBe(2);
    expect(h.assets).toHaveLength(4);
  });

  it("is prepared once, whatever else happens on the result screen", async () => {
    await playing(h, 2, TWO_ROUNDS);
    await solveRound(1);
    h.engine.chat(1, "hello");
    h.engine.chat(2, "hi");
    await advance(1000);

    expect(loadContent).toHaveBeenCalledTimes(2);
  });

  it("is loaded again when preparing it early failed", async () => {
    await playing(h, 2, TWO_ROUNDS);
    jest.mocked(loadContent).mockRejectedValueOnce(new Error("no database"));
    await solveRound(1);
    await advance(RULES.nextRoundMs);

    expect(loadContent).toHaveBeenCalledTimes(3);
    expect(h.view(1)).toMatchObject({
      phase: "preparing_round",
      round: { number: 2 },
    });
  });

  it("lets a first round go ahead of it", async () => {
    h.engine.close();
    const order: string[] = [];
    const unblock: (() => void)[] = [];
    h = createHarness(async (asset) => {
      order.push(asset.kind === "none" ? "none" : asset.name);
      if (order.length > 1) {
        await new Promise<void>((resolve) => unblock.push(resolve));
      }
      return fakePrepare(asset);
    });
    await playing(h, 2, TWO_ROUNDS);
    await solveRound(1);
    await advance(0);
    expect(order).toEqual(["art/1", "art/2"]);

    // The early picture is still rendering, and doesn't hold up a new game.
    const code = h.engine.create(user(11)).roomCode;
    h.engine.join(user(12), code);
    h.engine.start(11, true);
    await advance(0);
    expect(order).toEqual(["art/1", "art/2", "art/3"]);
    for (const resolve of unblock) resolve();
  });

  it("is not prepared after the last round", async () => {
    await playing(h, 2, { ...SETTINGS, rounds: 1 });
    await solveRound(1);
    await advance(RULES.nextRoundMs);

    expect(loadContent).toHaveBeenCalledTimes(1);
    expect(h.view(1).phase).toBe("game_end");
  });

  it("is dropped when the game ends before its round", async () => {
    await playing(h, 2, TWO_ROUNDS);
    await solveRound(1);
    h.engine.leave(2);
    await advance(RULES.nextRoundMs);

    expect(h.view(1).phase).toBe("game_end");
    expect(h.assets).toHaveLength(2);
  });
});

describe("a picture two rooms draw", () => {
  it("is rendered once, but each room gets its own id and key", async () => {
    h.engine.close();
    const prepare = jest.fn(fakePrepare);
    h = createHarness(prepare);
    jest.mocked(loadContent).mockImplementation(async () => fakeContent(1));
    lobby(h, 2, SETTINGS);
    const code = h.engine.create(user(11)).roomCode;
    h.engine.join(user(12), code);
    h.engine.start(1, true);
    h.engine.start(11, true);
    await advance(0);

    expect(prepare).toHaveBeenCalledTimes(1);
    const [first, second] = [sealedFor(1), sealedFor(11)];
    expect(first.id).not.toBe(second.id);
    expect(first.data).not.toBe(second.data);
    expect(sealedFor(2)).toEqual(first);
    // The name would give the answer away.
    expect(JSON.stringify([h.assets, h.sent, h.stages])).not.toContain("art/1");
  });
});

describe("a picture that can't be made", () => {
  const broken = async () => {
    throw new Error("no such file");
  };

  it("is replaced by another pick", async () => {
    h.engine.close();
    h = createHarness(jest.fn(fakePrepare).mockImplementationOnce(broken));
    await playing(h, 2, SETTINGS);

    expect(loadContent).toHaveBeenCalledTimes(2);
    expect(h.view(1).phase).toBe("in_round");
  });

  it("ends the game when no pick works", async () => {
    h.engine.close();
    h = createHarness(broken);
    lobby(h, 2, SETTINGS);
    h.engine.start(1, true);
    await advance(0);

    expect(h.view(1)).toMatchObject({
      phase: "game_end",
      endReason: "content_unavailable",
    });
  });
});

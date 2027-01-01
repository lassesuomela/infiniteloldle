import { logger } from "../../../configs/logger";
import { loadContent } from "../../../services/versus/content";
import { RULES } from "../../../services/versus/room";
import { stageMs } from "../../../services/versus/reveal";
import {
  advance,
  answerName,
  createHarness,
  fakeContent,
  lobby,
  playing,
  user,
  type Harness,
} from "../../helpers/versus";

jest.mock("../../../cache/cache");
jest.mock("../../../services/versus/content");

const content = jest.mocked(loadContent);

let h: Harness;

beforeEach(() => {
  jest.useFakeTimers();
  jest.resetAllMocks();
  jest.spyOn(logger, "error").mockImplementation(() => undefined);
  let n = 0;
  content.mockImplementation(async () => fakeContent(++n));
  h = createHarness();
});

afterEach(() => {
  h.engine.close();
  jest.useRealTimers();
});

const sentTo = (userId: number) =>
  h.sent.filter((message) => message.userId === userId).length;

const messages = (userId: number) =>
  h
    .view(userId)
    .chat.flatMap((entry) => (entry.kind === "message" ? [entry.text] : []));

const lastTo = (userId: number) => {
  const update = h.sent.findLast(
    (message) => message.userId === userId,
  )?.update;
  if (!update) throw new Error(`Nothing was sent to player ${userId}`);
  return update;
};

describe("what is sent when nothing changed", () => {
  it("sends no snapshot for a stage that only changes the picture", async () => {
    await playing(h, 2, { timeLimitSec: 60 });
    const snapshots = h.sent.length;
    const stages = h.stages.length;

    await advance(stageMs({ settings: h.view(1).settings }));

    expect(h.stages.length).toBeGreaterThan(stages);
    expect(h.sent).toHaveLength(snapshots);
  });

  it("sends no snapshot while players are still loading the round", async () => {
    lobby(h, 3);
    h.engine.start(1, true);
    await advance(0);
    const snapshots = h.sent.length;
    const roundId = h.view(1).round?.id ?? "";

    h.engine.roundReady(1, roundId);
    h.engine.roundReady(2, roundId);

    expect(h.sent).toHaveLength(snapshots);

    h.engine.roundReady(3, roundId);
    await advance(0);
    expect(h.view(1).round?.startsAt).not.toBeNull();
  });
});

describe("what is still sent", () => {
  it("tells the players when a round without a picture opens", async () => {
    let n = 0;
    content.mockImplementation(async () => ({
      ...fakeContent(++n),
      mode: "champion",
      asset: { kind: "none" },
    }));
    await playing(h, 2);

    const { round, serverNow } = h.view(1);

    expect(round?.asset).toBeNull();
    expect(serverNow).toBeGreaterThanOrEqual(round?.startsAt ?? Infinity);
  });

  it("sends a wrong guess's try to everyone", async () => {
    await playing(h, 3);
    const before = [1, 2, 3].map(sentTo);

    await h.engine.guess(1, "Wrong");

    expect([1, 2, 3].map(sentTo)).toEqual(before.map((count) => count + 1));
    expect(h.view(3).players.find((p) => p.id === 1)?.tries).toBe(1);
    expect(h.view(1).me.guesses).toHaveLength(1);
    expect(h.view(3).me.guesses).toHaveLength(0);
  });

  it("sends a hidden message's author only to those it is hidden from", async () => {
    await playing(h, 3, { scoring: "speed" });
    await h.engine.guess(1, answerName(1));
    const before = [1, 2, 3].map(sentTo);

    h.engine.chat(1, "that was easy");

    expect([1, 2, 3].map(sentTo)).toEqual(before.map((count) => count + 1));
    expect(h.view(2).hiddenChatters).toEqual(["Player1"]);
    expect(h.view(1).hiddenChatters).toEqual([]);
  });

  it("sends the room again to a player who joins again", async () => {
    const code = await playing(h, 2);
    const before = sentTo(2);

    h.engine.join(user(2), code);

    expect(sentTo(2)).toBe(before + 1);
  });

  it("sends the room to a player who left and came back", () => {
    const code = lobby(h, 3);
    h.engine.leave(3);
    const before = sentTo(3);

    h.engine.join(user(3), code);

    expect(sentTo(3)).toBe(before + 1);
    expect(h.view(3).players.map((p) => p.id)).toEqual([1, 2, 3]);
  });

  it("sends the key when the round opens", async () => {
    lobby(h, 2);
    h.engine.start(1, true);
    await advance(0);
    const roundId = h.view(1).round?.id ?? "";
    h.engine.roundReady(1, roundId);
    h.engine.roundReady(2, roundId);
    expect(h.view(1).round?.asset).toBeNull();

    await advance(5000);

    expect(h.view(1).round?.asset).not.toBeNull();
    expect(h.view(2).round?.asset).not.toBeNull();
  });
});

describe("what a client already holds is left out", () => {
  it("sends a player's guesses only to the player who made them", async () => {
    await playing(h, 3);

    await h.engine.guess(1, "Wrong");

    expect(lastTo(1).me.guesses).toHaveLength(1);
    expect(lastTo(2).me).not.toHaveProperty("guesses");
    expect(lastTo(2).players.find((p) => p.id === 1)?.tries).toBe(1);
    expect(h.view(2).me.guesses).toEqual([]);
  });

  it("sends the guesses of the same player again after each new one", async () => {
    await playing(h, 2);

    await h.engine.guess(1, "Wrong");
    await h.engine.guess(1, "Wronger");

    expect(lastTo(1).me.guesses?.map((g) => g.guess)).toEqual([
      "Wrong",
      "Wronger",
    ]);
  });

  it("sends the chat only when it changed", async () => {
    await playing(h, 3);

    h.engine.chat(2, "hello");
    expect(lastTo(1).chat?.at(-1)).toMatchObject({ text: "hello" });
    expect(lastTo(3).chat?.at(-1)).toMatchObject({ text: "hello" });

    await h.engine.guess(1, "Wrong");
    expect(lastTo(3)).not.toHaveProperty("chat");
    expect(lastTo(3)).not.toHaveProperty("hiddenChatters");
    expect(h.view(3).chat.at(-1)).toMatchObject({ text: "hello" });
  });

  it("sends the chat again to a player it changed for alone", async () => {
    await playing(h, 3, { scoring: "speed" });
    await h.engine.guess(1, answerName(1));

    h.engine.chat(1, "that was easy");

    expect(lastTo(1).chat?.at(-1)).toMatchObject({ text: "that was easy" });
    expect(lastTo(2).hiddenChatters).toEqual(["Player1"]);
    expect(messages(2)).toEqual([]);
  });

  it("clears a player's guesses when the next round opens", async () => {
    await playing(h, 2, { rounds: 2 });
    await h.engine.guess(2, "Wrong");
    await h.engine.guess(1, answerName(1));
    expect(h.view(2).me.guesses).toHaveLength(1);
    const before = sentTo(2);

    await advance(RULES.nextRoundMs);

    expect(h.view(2).round?.number).toBe(2);
    const updates = h.sent.filter((m) => m.userId === 2).slice(before);
    expect(updates.map((m) => m.update.me.guesses)).toContainEqual([]);
    expect(h.view(2).me.guesses).toEqual([]);
  });

  it("sends the history when a round ends, then leaves it out", async () => {
    await playing(h, 2, { rounds: 2 });
    await h.engine.guess(2, "Wrong");

    await h.engine.guess(1, answerName(1));

    expect(lastTo(2).history).toHaveLength(1);
    h.engine.chat(2, "gg");
    expect(lastTo(1)).not.toHaveProperty("history");
    expect(h.view(1).history).toHaveLength(1);
    const before = sentTo(1);

    await advance(RULES.nextRoundMs);

    const updates = h.sent.filter((m) => m.userId === 1).slice(before);
    expect(updates.map((m) => m.update.history)).toContainEqual([]);
    expect(h.view(1).history).toEqual([]);
  });

  it("sends everything to a player who joins again", async () => {
    const code = await playing(h, 2);
    await h.engine.guess(2, "Wrong");
    h.engine.chat(1, "hello");

    h.engine.join(user(2), code);

    expect(lastTo(2)).toMatchObject({
      me: { guesses: [{ guess: "Wrong" }] },
      chat: expect.arrayContaining([
        expect.objectContaining({ text: "hello" }),
      ]) as unknown,
      hiddenChatters: [],
      history: [],
    });
  });

  it("sends everything to a player who is new to the room", () => {
    const code = lobby(h, 2);
    h.engine.chat(1, "hello");
    h.engine.leave(2);

    h.engine.join(user(2), code);

    expect(lastTo(2).chat).toBeDefined();
    expect(lastTo(2).me.guesses).toEqual([]);
  });

  it("sends the whole room again once a minute has passed", async () => {
    await playing(h, 2, { timeLimitSec: 180 });
    const before = sentTo(2);

    await advance(RULES.resyncMs + 10_000);

    const updates = h.sent.filter((m) => m.userId === 2).slice(before);
    const whole = updates.filter(
      ({ update }) =>
        update.chat !== undefined &&
        update.history !== undefined &&
        update.me.guesses !== undefined,
    );
    expect(updates).toHaveLength(1);
    expect(whole).toHaveLength(1);
  });
});

describe("a client that keeps what it holds", () => {
  // Joining again sends the whole room, which makes it the answer to compare to.
  function expectInSync(code: string, players: number[]): void {
    for (const id of players) {
      const held = { ...h.view(id), version: 0, serverNow: 0 };
      h.engine.join(user(id), code);
      expect({ ...h.view(id), version: 0, serverNow: 0 }).toEqual(held);
    }
  }

  it("never differs from the whole room, through a whole game", async () => {
    const players = [1, 2, 3];
    const code = lobby(h, 3, { scoring: "speed", rounds: 2, timeLimitSec: 60 });
    expectInSync(code, players);
    h.engine.chat(2, "hi everyone");
    h.engine.setReady(2, true);
    h.engine.setReady(3, true);
    expectInSync(code, players);

    h.engine.start(1, true);
    await advance(0);
    const roundId = h.view(1).round?.id ?? "";
    for (const id of players) h.engine.roundReady(id, roundId);
    expectInSync(code, players);
    await advance(RULES.countdownMs);
    expectInSync(code, players);

    await h.engine.guess(2, "Wrong");
    expectInSync(code, players);
    await h.engine.guess(3, "Wrong");
    await h.engine.guess(3, "Wronger");
    h.engine.chat(3, "this is hard");
    expectInSync(code, players);
    await h.engine.guess(1, answerName(1));
    h.engine.chat(1, "that was easy");
    expectInSync(code, players);
    await h.engine.guess(2, "Wrongest");
    await advance(30_000);
    expectInSync(code, players);
    await h.engine.guess(2, answerName(1));
    expectInSync(code, players);

    await advance(60_000);
    expectInSync(code, players);
    await advance(RULES.nextRoundMs);
    expectInSync(code, players);
    const second = h.view(1).round?.id ?? "";
    for (const id of players) h.engine.roundReady(id, second);
    await advance(RULES.countdownMs);
    await h.engine.guess(3, "Wrong");
    h.engine.chat(2, "round two");
    expectInSync(code, players);
    await advance(60_000);
    expectInSync(code, players);

    await advance(RULES.nextRoundMs);
    expect(h.view(1).phase).toBe("game_end");
    expect(h.view(2).history).toHaveLength(2);
    expectInSync(code, players);
    h.engine.returnToLobby(1);
    expectInSync(code, players);
  });
});

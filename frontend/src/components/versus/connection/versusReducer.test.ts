import { describe, expect, it } from "vitest";
import type {
  VersusChatEntry,
  VersusGuess,
  VersusRoomUpdate,
  VersusRoundAsset,
} from "../../../types/versus";
import { roomView } from "../testing/testData";
import {
  initialVersusState,
  type VersusAction,
  versusReducer,
} from "./versusReducer";

const run = (...actions: VersusAction[]) =>
  actions.reduce(versusReducer, initialVersusState);

const receive = (
  version: number,
  overrides: Parameters<typeof roomView>[0] = {},
): VersusAction => ({
  type: "state",
  view: roomView({ version, ...overrides }),
  receivedAt: 1000,
});

const sealed = (id: string, roundId = "round-1"): VersusRoundAsset => ({
  roundId,
  mode: "splash",
  asset: {
    kind: "sealed",
    id,
    stages: 24,
    maxBlur: 0.026,
    iv: "iv",
    data: "data",
  },
});

const asset = sealed("asset-1");

const picture = (
  stage: number,
  assetId = "asset-1",
  roundId = "round-1",
): VersusAction => ({
  type: "picture",
  picture: { roundId, assetId, stage, blur: 0.01, src: `stage${stage}` },
});

const note = (id: number, text: string): VersusChatEntry => ({
  id,
  at: id,
  kind: "message",
  playerId: 2,
  nickname: "Player 2",
  text,
});

const tried = (name: string): VersusGuess => ({
  guess: name,
  correct: false,
  feedback: { championKey: name, name },
});

// What the server sends a client that holds the guesses, chat and history.
const kept = (
  version: number,
  overrides: Partial<VersusRoomUpdate> = {},
): VersusAction => {
  const { me, ...room } = roomView({ version });
  const update: VersusRoomUpdate = {
    ...room,
    me: { id: me.id, answer: me.answer, points: me.points },
    ...overrides,
  };
  if (!overrides.history) delete update.history;
  if (!overrides.chat) delete update.chat;
  if (!overrides.hiddenChatters) delete update.hiddenChatters;
  return { type: "state", view: update, receivedAt: 1000 };
};

describe("a snapshot that leaves out what the client holds", () => {
  const held = receive(1, {
    me: { id: 1, guesses: [tried("Ahri")], answer: null, points: null },
    chat: [note(1, "hi")],
    hiddenChatters: ["Player 3"],
  });

  it("keeps the guesses, chat and history it has", () => {
    const { room } = run(held, kept(2));

    expect(room?.version).toBe(2);
    expect(room?.me.guesses).toEqual([tried("Ahri")]);
    expect(room?.chat).toEqual([note(1, "hi")]);
    expect(room?.hiddenChatters).toEqual(["Player 3"]);
  });

  it("takes the pieces a snapshot does carry, even when they are empty", () => {
    const { room } = run(
      held,
      kept(2, {
        me: { id: 1, guesses: [], answer: null, points: null },
        chat: [],
        hiddenChatters: [],
      }),
    );

    expect(room?.me.guesses).toEqual([]);
    expect(room?.chat).toEqual([]);
    expect(room?.hiddenChatters).toEqual([]);
  });

  it("takes the one piece that changed and keeps the rest", () => {
    const { room } = run(
      held,
      kept(2, { chat: [note(1, "hi"), note(2, "gg")] }),
    );

    expect(room?.chat).toHaveLength(2);
    expect(room?.me.guesses).toEqual([tried("Ahri")]);
  });

  it("keeps nothing from another room", () => {
    const { room } = run(held, kept(2, { code: "OTHER123" }));

    expect(room?.code).toBe("OTHER123");
    expect(room?.me.guesses).toEqual([]);
    expect(room?.chat).toEqual([]);
  });

  it("keeps the pieces when a stale snapshot is ignored", () => {
    const { room } = run(held, kept(2), kept(1, { chat: [note(9, "old")] }));

    expect(room?.version).toBe(2);
    expect(room?.chat).toEqual([note(1, "hi")]);
  });
});

describe("versusReducer", () => {
  it("ignores an older or equal version of the room", () => {
    expect(run(receive(5), receive(4)).room?.version).toBe(5);
    const repeated = run(
      receive(5, { phase: "lobby" }),
      receive(5, { phase: "game_end" }),
    );
    expect(repeated.room?.phase).toBe("lobby");
    expect(run(receive(5), receive(6)).room?.version).toBe(6);
  });

  it("accepts a lower version from another room", () => {
    const state = run(receive(500), receive(2, { code: "OTHER000" }));
    expect(state.room?.code).toBe("OTHER000");
  });

  it("keeps an asset that arrives before its round's state", () => {
    const state = run({ type: "asset", payload: asset }, receive(1));
    expect(state.asset).toEqual(asset);
  });

  it("keeps the sharpest stage of the round's picture", () => {
    const state = run(
      { type: "asset", payload: asset },
      picture(0),
      picture(3),
      picture(2),
    );

    expect(state.picture).toMatchObject({ stage: 3, src: "stage3" });
  });

  it("ignores a stage of another picture or round", () => {
    const state = run(
      { type: "asset", payload: asset },
      picture(1),
      picture(5, "asset-old"),
      picture(6, "asset-1", "round-0"),
    );

    expect(state.picture).toMatchObject({ stage: 1 });
    expect(run(picture(1)).picture).toBeNull();
  });

  it("starts over with a new picture, and keeps it when the same one is sent again", () => {
    const resent = run({ type: "asset", payload: asset }, picture(4), {
      type: "asset",
      payload: asset,
    });
    expect(resent.picture).toMatchObject({ stage: 4 });

    const replaced = run({ type: "asset", payload: asset }, picture(4), {
      type: "asset",
      payload: sealed("asset-2"),
    });
    expect(replaced.picture).toBeNull();
  });

  it("keeps the server clock offset", () => {
    expect(run(receive(1, { serverNow: 61_000 })).clockOffset).toBe(60_000);
  });

  // Each snapshot below is sent at 61_000 + its version by the server.
  const delayed = (version: number, delayMs: number, code = "ROOM0000") =>
    ({
      type: "state",
      view: roomView({ version, code, serverNow: 61_000 + version }),
      receivedAt: 1000 + version + delayMs,
    }) satisfies VersusAction;

  it("doesn't turn the clock back for a snapshot that was slow to arrive", () => {
    expect(run(delayed(1, 50), delayed(2, 800)).clockOffset).toBe(59_950);
    expect(run(delayed(1, 800), delayed(2, 50)).clockOffset).toBe(59_950);
  });

  it("measures the clock again for another room, or when it was changed", () => {
    const other = run(delayed(1, 50), delayed(2, 800, "OTHER000"));
    expect(other.clockOffset).toBe(59_200);
    expect(run(delayed(1, 50), delayed(2, 3_600_000)).clockOffset).toBe(
      -3_540_000,
    );
  });

  it.each(["kicked", "room_closed", "replaced", "unauthorized"] as const)(
    "drops the room when it is %s",
    (reason) => {
      const state = run(
        receive(1),
        { type: "asset", payload: asset },
        { type: "exit", reason },
      );
      expect(state).toMatchObject({
        exit: reason,
        room: null,
        asset: null,
        picture: null,
      });
    },
  );

  it("drops the room on leaving, without an exit screen", () => {
    const state = run(receive(9), { type: "left" });
    expect(state).toMatchObject({ room: null, exit: null });
  });

  it("can join again after an exit", () => {
    const state = run(
      receive(1),
      { type: "exit", reason: "replaced" },
      { type: "restart" },
    );
    expect(state).toEqual(initialVersusState);
  });

  it("keeps the room while reconnecting", () => {
    const lost = run(
      { type: "connected" },
      receive(1),
      { type: "disconnected", at: 2000 },
      { type: "reconnectAttempt", attempt: 3 },
    );
    expect(lost).toMatchObject({
      connection: "reconnecting",
      disconnectedAt: 2000,
      attempt: 3,
    });
    expect(lost.room).not.toBeNull();

    const failed = versusReducer(lost, { type: "connectFailed" });
    expect(failed.connection).toBe("reconnecting");

    // The socket is back before the room has answered.
    const back = versusReducer(failed, { type: "connected" });
    expect(back).toMatchObject({
      connection: "rejoining",
      disconnectedAt: 2000,
      attempt: 0,
    });
    expect(back.room).not.toBeNull();

    const answered = versusReducer(back, receive(2));
    expect(answered).toMatchObject({
      connection: "connected",
      disconnectedAt: null,
    });
  });

  it("reports a first connection that fails", () => {
    expect(run({ type: "connectFailed" }).connection).toBe("failed");
  });
});

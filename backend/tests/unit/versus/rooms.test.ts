import {
  advance,
  createHarness,
  errorCode,
  lobby,
  user,
  type Harness,
} from "../../helpers/versus";

jest.mock("../../../cache/cache");
jest.mock("../../../services/versus/content");

let h: Harness;

beforeEach(() => {
  jest.useFakeTimers();
  h = createHarness();
});

afterEach(() => {
  h.engine.close();
  jest.useRealTimers();
});

const ids = (userId: number) => h.view(userId).players.map((p) => p.id);

describe("creating and joining", () => {
  it("creates a lobby with default settings", () => {
    const { roomCode } = h.engine.create(user(1));

    expect(roomCode).toMatch(/^[A-Z0-9]{8}$/);
    expect(h.view(1)).toMatchObject({
      code: roomCode,
      phase: "lobby",
      settings: {
        maxPlayers: 8,
        rounds: 10,
        modes: ["champion", "splash", "ability", "item", "oldItem"],
        timeLimitSec: 90,
        scoring: "first",
      },
      players: [
        { id: 1, nickname: "Player1", isHost: true, status: "connected" },
      ],
    });
  });

  it("shows a joining player to everyone", () => {
    lobby(h, 2);

    expect(ids(1)).toEqual([1, 2]);
    expect(ids(2)).toEqual([1, 2]);
    expect(h.view(1).chat.at(-1)).toMatchObject({
      kind: "system",
      event: "joined",
      nickname: "Player2",
    });
  });

  it("does not add the same player twice", () => {
    const code = lobby(h, 2);

    h.engine.join(user(2), code);

    expect(ids(1)).toEqual([1, 2]);
  });

  it("rejects an unknown code", () => {
    expect(errorCode(() => h.engine.join(user(1), "AAAAAAAA"))).toBe(
      "ROOM_NOT_FOUND",
    );
  });

  it("rejects a player over the limit, with the counts", () => {
    const code = lobby(h, 2, { maxPlayers: 2 });

    expect(() => h.engine.join(user(3), code)).toThrow(
      expect.objectContaining({
        code: "ROOM_FULL",
        details: { players: 2, maxPlayers: 2 },
      }),
    );
    expect(ids(1)).toEqual([1, 2]);
  });

  it("rejects a new player while a game runs", () => {
    const code = lobby(h, 2);
    h.engine.start(1, true);

    expect(errorCode(() => h.engine.join(user(3), code))).toBe(
      "GAME_IN_PROGRESS",
    );
  });

  it("moves a player out of their previous room", () => {
    lobby(h, 2);
    const other = h.engine.create(user(3)).roomCode;

    h.engine.join(user(2), other);

    expect(ids(1)).toEqual([1]);
    expect(ids(2)).toEqual([3, 2]);
  });

  it("keeps the player in their room when the other join fails", () => {
    lobby(h, 2);

    errorCode(() => h.engine.join(user(2), "AAAAAAAA"));

    expect(ids(1)).toEqual([1, 2]);
  });

  it("limits the number of rooms", () => {
    for (let id = 1; id <= 500; id++) h.engine.create(user(id));

    expect(errorCode(() => h.engine.create(user(501)))).toBe("SERVER_FULL");
    expect(errorCode(() => h.engine.create(user(1)))).toBe("SERVER_FULL");
    expect(errorCode(() => h.engine.setReady(1, true))).toBeNull();
  });
});

describe("settings messages", () => {
  const changes = () =>
    h
      .view(1)
      .chat.flatMap((entry) =>
        entry.kind === "system" && entry.event === "settings_changed"
          ? [entry.change]
          : [],
      );

  it("say what changed, from what to what", () => {
    lobby(h, 2);
    h.engine.updateSettings(1, { rounds: 9 });
    h.engine.updateSettings(1, { scoring: "speed", timeLimitSec: 30 });

    expect(changes()).toStrictEqual([
      { setting: "rounds", before: 10, after: 9 },
      { setting: "timeLimitSec", before: 90, after: 30 },
      { setting: "scoring", before: "first", after: "speed" },
    ]);
  });

  it("merge steps of one setting, and vanish when it is put back", () => {
    lobby(h, 2);
    h.engine.updateSettings(1, { rounds: 9 });
    h.engine.updateSettings(1, { rounds: 8 });
    expect(changes()).toStrictEqual([
      { setting: "rounds", before: 10, after: 8 },
    ]);

    h.engine.updateSettings(1, { rounds: 10 });
    expect(changes()).toStrictEqual([]);
  });

  it("start a new line once someone has said something", () => {
    lobby(h, 2);
    h.engine.updateSettings(1, { rounds: 9 });
    h.engine.chat(2, "more please");
    h.engine.updateSettings(1, { rounds: 10 });

    expect(changes()).toStrictEqual([
      { setting: "rounds", before: 10, after: 9 },
      { setting: "rounds", before: 9, after: 10 },
    ]);
  });

  it("ignore an update that changes nothing", () => {
    lobby(h, 2);
    h.engine.updateSettings(1, {
      rounds: 10,
      modes: ["splash", "champion", "ability", "item", "oldItem"],
    });
    expect(changes()).toStrictEqual([]);
  });
});

describe("lobby actions", () => {
  it("needs a room", () => {
    expect(errorCode(() => h.engine.setReady(9, true))).toBe("NOT_IN_ROOM");
  });

  it("lets only the host kick, and never themselves", () => {
    lobby(h, 3);

    expect(errorCode(() => h.engine.kick(2, 3))).toBe("NOT_HOST");
    expect(errorCode(() => h.engine.kick(1, 1))).toBe("INVALID_STATE");
    expect(errorCode(() => h.engine.kick(1, 9))).toBe("PLAYER_NOT_FOUND");

    h.engine.kick(1, 3);

    expect(ids(1)).toEqual([1, 2]);
    expect(h.removed).toEqual([{ userId: 3, reason: "kicked" }]);
    expect(errorCode(() => h.engine.setReady(3, true))).toBe("NOT_IN_ROOM");
  });

  it("merges settings changed by the host", () => {
    lobby(h, 3);

    expect(errorCode(() => h.engine.updateSettings(2, { rounds: 3 }))).toBe(
      "NOT_HOST",
    );
    h.engine.updateSettings(1, { rounds: 3 });
    h.engine.updateSettings(1, { modes: ["item"] });

    expect(h.view(2).settings).toMatchObject({ rounds: 3, modes: ["item"] });
  });

  it("does not let the limit drop below the player count", () => {
    lobby(h, 3);

    expect(errorCode(() => h.engine.updateSettings(1, { maxPlayers: 2 }))).toBe(
      "TOO_MANY_PLAYERS",
    );
    expect(h.view(1).settings.maxPlayers).toBe(8);
  });

  it("needs a time limit for speed scoring", () => {
    lobby(h, 2, { scoring: "speed" });

    expect(
      errorCode(() => h.engine.updateSettings(1, { timeLimitSec: null })),
    ).toBe("SPEED_NEEDS_TIME_LIMIT");
    expect(h.view(1).settings.timeLimitSec).toBe(90);
  });

  it("tracks who is ready", () => {
    lobby(h, 2);

    h.engine.setReady(2, true);

    expect(h.view(1).players.map((p) => p.ready)).toEqual([false, true]);
  });

  it("passes the host on when the host leaves", () => {
    lobby(h, 3);

    h.engine.leave(1);

    expect(h.view(2).players[0]).toMatchObject({ id: 2, isHost: true });
  });

  it("deletes an empty room", () => {
    const code = lobby(h, 1);

    h.engine.leave(1);

    expect(errorCode(() => h.engine.join(user(2), code))).toBe(
      "ROOM_NOT_FOUND",
    );
  });
});

describe("starting", () => {
  it("needs two players and the host", () => {
    lobby(h, 1);
    expect(errorCode(() => h.engine.start(1, true))).toBe("NOT_ENOUGH_PLAYERS");

    h.engine.join(user(2), h.view(1).code);
    expect(errorCode(() => h.engine.start(2, true))).toBe("NOT_HOST");
  });

  it("waits for everyone to be ready unless forced", () => {
    lobby(h, 3);
    h.engine.setReady(2, true);

    expect(errorCode(() => h.engine.start(1, false))).toBe("NOT_ALL_READY");

    h.engine.setReady(3, true);
    h.engine.start(1, false);
    expect(h.view(1).phase).toBe("preparing_round");
  });

  it("says who it leaves behind", () => {
    lobby(h, 3);
    h.engine.disconnect(3);

    h.engine.start(1, true);

    expect(h.view(1).players.map((p) => p.id)).toEqual([1, 2]);
    expect(h.view(1).chat.at(-1)).toMatchObject({
      event: "left",
      nickname: "Player3",
    });
  });

  it("starts one game when asked twice", async () => {
    lobby(h, 2);

    h.engine.start(1, true);

    expect(errorCode(() => h.engine.start(1, true))).toBe("INVALID_STATE");
    await advance(0);
  });
});

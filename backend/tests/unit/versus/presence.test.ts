import { RULES } from "../../../services/versus/room";
import { loadContent, loadTarget } from "../../../services/versus/content";
import {
  advance,
  answerName,
  createHarness,
  errorCode,
  fakeContent,
  fakeTarget,
  lobby,
  playing,
  rejection,
  user,
  type Harness,
} from "../../helpers/versus";

jest.mock("../../../cache/cache");
jest.mock("../../../services/versus/content");

let h: Harness;

beforeEach(() => {
  jest.useFakeTimers();
  jest.resetAllMocks();
  let n = 0;
  jest.mocked(loadContent).mockImplementation(async () => fakeContent(++n));
  jest
    .mocked(loadTarget)
    .mockImplementation(async (_mode, ref) => fakeTarget(ref));
  h = createHarness();
});

afterEach(() => {
  h.engine.close();
  jest.useRealTimers();
});

const player = (viewer: number, id: number) =>
  h.view(viewer).players.find((p) => p.id === id);

describe("disconnecting mid-round", () => {
  it("pauses the game and rejects guesses", async () => {
    await playing(h, 3);

    h.engine.disconnect(3);

    expect(h.view(1).pause).toMatchObject({
      resumesAt: Date.now() + 30_000,
      waitingFor: [
        { playerId: 3, nickname: "Player3", until: Date.now() + 30_000 },
      ],
    });
    expect(player(1, 3)?.status).toBe("disconnected");
    expect(await rejection(h.engine.guess(1, "Ahri"))).toBe("PAUSED");
  });

  it("stops the clock until the player is back", async () => {
    const code = await playing(h, 2, { scoring: "speed", timeLimitSec: 60 });
    await h.engine.guess(2, "Ahri");
    await advance(10_000);
    h.engine.disconnect(2);
    await advance(20_000);
    h.assets.length = 0;

    h.engine.join(user(2), code);

    expect(h.view(2).pause).toBeNull();
    expect(h.view(2).me.guesses).toHaveLength(1);
    expect(h.assets.map((a) => a.userId)).toEqual([2]);
    await h.engine.guess(2, answerName(1));
    expect(player(1, 2)?.solvedInMs).toBe(10_000);
    await advance(49_000);
    expect(h.view(1).phase).toBe("in_round");
    await advance(1000);
    expect(h.view(1).phase).toBe("round_end");
  });

  it("gives each disconnected player their own 30 seconds", async () => {
    const code = await playing(h, 4);
    h.engine.disconnect(3);
    await advance(20_000);
    h.engine.disconnect(4);

    await advance(10_000);
    expect(player(1, 3)?.status).toBe("away");
    expect(h.view(1).pause?.waitingFor.map((w) => w.playerId)).toEqual([4]);

    h.engine.join(user(4), code);
    expect(h.view(1).pause).toBeNull();
    expect(h.view(1).phase).toBe("in_round");
  });

  it("lets an expired player back in with their score", async () => {
    const code = await playing(h, 3, { scoring: "speed", timeLimitSec: 60 });
    await h.engine.guess(3, answerName(1));
    h.engine.disconnect(3);
    await advance(30_000);
    expect(player(1, 3)).toMatchObject({ status: "away", score: 100 });

    h.engine.join(user(3), code);

    expect(player(1, 3)).toMatchObject({ status: "connected", score: 100 });
  });

  it("ends the game when fewer than two players remain", async () => {
    await playing(h, 2);
    h.engine.disconnect(2);

    await advance(30_000);

    expect(h.view(1)).toMatchObject({
      phase: "game_end",
      endReason: "not_enough_players",
      pause: null,
    });
    expect(h.view(1).players).toHaveLength(2);
  });

  it("stops pausing for a player who has used their pauses", async () => {
    const code = await playing(h, 3);
    for (let n = 0; n < 2; n++) {
      h.engine.disconnect(3);
      h.engine.join(user(3), code);
    }

    h.engine.disconnect(3);

    expect(h.view(1).pause).toBeNull();
    expect(player(1, 3)?.status).toBe("away");
  });

  it("lets only the host stop waiting", async () => {
    await playing(h, 3);
    h.engine.disconnect(3);

    expect(errorCode(() => h.engine.resume(2))).toBe("NOT_HOST");
    h.engine.resume(1);

    expect(h.view(1).pause).toBeNull();
    expect(player(1, 3)?.status).toBe("away");
    expect(errorCode(() => h.engine.resume(1))).toBe("INVALID_STATE");
  });

  it("passes the host on when the host doesn't come back", async () => {
    await playing(h, 3);
    h.engine.disconnect(1);

    await advance(30_000);

    expect(player(2, 2)?.isHost).toBe(true);
    expect(player(2, 1)?.isHost).toBe(false);
  });

  it("finishes the round when the only unsolved player leaves", async () => {
    await playing(h, 3, { scoring: "speed" });
    await h.engine.guess(1, answerName(1));
    await h.engine.guess(2, answerName(1));

    h.engine.leave(3);

    expect(h.view(1).phase).toBe("round_end");
  });

  it("holds the next round between rounds", async () => {
    await playing(h, 2);
    await h.engine.guess(1, answerName(1));
    h.engine.disconnect(2);

    await advance(20_000);

    expect(h.view(1).phase).toBe("round_end");
  });

  it("holds a round that is still loading", async () => {
    lobby(h, 2);
    h.engine.start(1, true);
    h.engine.disconnect(2);
    await advance(10_000);

    expect(h.view(1).phase).toBe("preparing_round");
    h.engine.join(user(2), h.view(1).code);
    await advance(3000);
    expect(h.view(1).phase).toBe("in_round");
  });
});

describe("rejoining between rounds and after the game", () => {
  it("returns the round result", async () => {
    const code = await playing(h, 2);
    await h.engine.guess(1, answerName(1));
    h.engine.disconnect(2);

    h.engine.join(user(2), code);

    expect(h.view(2)).toMatchObject({
      phase: "round_end",
      pause: null,
      history: [{ number: 1 }],
    });
  });

  it("returns the final standings", async () => {
    const code = await playing(h, 2, { rounds: 1 });
    await h.engine.guess(1, answerName(1));
    await advance(RULES.nextRoundMs);
    h.engine.disconnect(2);

    h.engine.join(user(2), code);

    expect(h.view(2)).toMatchObject({
      phase: "game_end",
      players: [{ id: 1 }, { id: 2, status: "connected" }],
    });
  });
});

describe("disconnecting outside a game", () => {
  it("keeps a lobby spot for 5 minutes", async () => {
    const code = lobby(h, 3);
    h.engine.disconnect(2);
    h.engine.disconnect(3);
    expect(h.view(1).pause).toBeNull();

    await advance(RULES.lobbyHoldMs - 1000);
    h.engine.join(user(2), code);
    await advance(1000);

    expect(h.view(1).players.map((p) => p.id)).toEqual([1, 2]);
  });

  it("keeps a host's lobby while they are away sharing the invite", async () => {
    const code = lobby(h, 2);
    h.engine.disconnect(1);

    await advance(60_000);
    h.engine.join(user(1), code);

    expect(player(1, 1)).toMatchObject({ isHost: true, status: "connected" });
  });

  it("deletes a room nobody comes back to", async () => {
    const code = lobby(h, 2);
    h.engine.disconnect(1);
    h.engine.disconnect(2);

    await advance(RULES.lobbyHoldMs);

    expect(errorCode(() => h.engine.join(user(3), code))).toBe(
      "ROOM_NOT_FOUND",
    );
  });

  it("keeps a player in the final standings", async () => {
    await playing(h, 2, { rounds: 1 });
    await h.engine.guess(1, answerName(1));
    await advance(RULES.nextRoundMs);
    h.engine.disconnect(1);

    await advance(30_000);

    expect(h.view(2).players.map((p) => p.id)).toEqual([1, 2]);
    expect(player(2, 2)?.isHost).toBe(true);
    h.engine.returnToLobby(2);
    expect(h.view(2).players.map((p) => p.id)).toEqual([2]);
  });

  it("deletes a room once a whole game is abandoned", async () => {
    const code = await playing(h, 2);
    h.engine.disconnect(1);
    h.engine.disconnect(2);

    await advance(30_000);
    await advance(30_000);

    expect(errorCode(() => h.engine.join(user(3), code))).toBe(
      "ROOM_NOT_FOUND",
    );
  });
});

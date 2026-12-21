import { logger } from "../../../configs/logger";
import { STAGES } from "../../../services/versus/assets";
import { loadContent } from "../../../services/versus/content";
import { RULES } from "../../../services/versus/room";
import {
  advance,
  answerName,
  createHarness,
  errorCode,
  fakeContent,
  lobby,
  openRound,
  playing,
  rejection,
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

const player = (viewer: number, id: number) =>
  h.view(viewer).players.find((p) => p.id === id);

describe("preparing a round", () => {
  it("sends the asset and waits for every player", async () => {
    lobby(h, 2);
    h.engine.start(1, true);
    await advance(0);

    expect(h.assets.map((a) => a.userId)).toEqual([1, 2]);
    expect(h.assets[0]?.payload.asset).toMatchObject({
      kind: "sealed",
      stages: STAGES,
    });
    expect(h.view(1)).toMatchObject({
      phase: "preparing_round",
      round: { number: 1, total: 10, mode: "splash", startsAt: null },
    });

    const roundId = h.view(1).round?.id ?? "";
    h.engine.roundReady(1, roundId);
    h.engine.roundReady(2, "another-round");
    expect(h.view(1).phase).toBe("preparing_round");

    h.engine.roundReady(2, roundId);
    expect(h.view(1)).toMatchObject({
      phase: "in_round",
      round: { startsAt: Date.now() + 5000, endsAt: Date.now() + 95_000 },
    });
  });

  it("starts anyway after three seconds", async () => {
    lobby(h, 2);
    h.engine.start(1, true);

    await advance(2999);
    expect(h.view(1).phase).toBe("preparing_round");
    await advance(1);
    expect(h.view(1).phase).toBe("in_round");
  });

  it("ends the game when no round can be loaded", async () => {
    content.mockRejectedValue(new Error("no images"));
    lobby(h, 2);
    h.engine.start(1, true);
    await advance(0);

    expect(h.view(2)).toMatchObject({
      phase: "game_end",
      endReason: "content_unavailable",
    });
    expect(logger.error).toHaveBeenCalled();
  });
});

describe("guessing", () => {
  it("is closed until the countdown ends", async () => {
    lobby(h, 2);
    h.engine.start(1, true);
    expect(await rejection(h.engine.guess(1, "Ahri"))).toBe("NOT_STARTED");

    await advance(3000);
    expect(await rejection(h.engine.guess(1, "Ahri"))).toBe("NOT_STARTED");
  });

  it("shows feedback to the guesser and only a count to others", async () => {
    await playing(h, 2);

    await expect(h.engine.guess(1, "Ahri")).resolves.toEqual({
      correct: false,
    });

    expect(h.view(1).me.guesses).toEqual([
      {
        guess: "Ahri",
        correct: false,
        feedback: { championKey: "Ahri", name: "Ahri" },
      },
    ]);
    expect(h.view(2).me.guesses).toEqual([]);
    expect(player(2, 1)?.tries).toBe(1);
  });

  it("rejects repeated and unknown guesses without counting them", async () => {
    await playing(h, 2);
    await h.engine.guess(1, "Ahri");

    expect(await rejection(h.engine.guess(1, "Ahri"))).toBe("ALREADY_GUESSED");
    expect(await rejection(h.engine.guess(1, "AHRI"))).toBe("ALREADY_GUESSED");
    expect(await rejection(h.engine.guess(1, "Nobody"))).toBe("UNKNOWN_GUESS");
    expect(player(2, 1)?.tries).toBe(1);
  });

  it("caps the guesses in a round", async () => {
    jest.replaceProperty(RULES, "maxGuesses", 2);
    await playing(h, 2);
    await h.engine.guess(1, "Ahri");
    await h.engine.guess(1, "Lux");

    expect(await rejection(h.engine.guess(1, "Garen"))).toBe("RATE_LIMITED");
  });

  it("never sends the answer to a player who hasn't solved", async () => {
    await playing(h, 3, { scoring: "speed" });
    await h.engine.guess(1, answerName(1));
    await h.engine.guess(2, "Ahri");

    const seen = h.sent.filter((message) => message.userId !== 1);
    expect(seen.length).toBeGreaterThan(0);
    expect(JSON.stringify(seen)).not.toMatch(/Answer1|Key1|Title1/);
    expect(h.view(1).me.answer?.name).toBe("Answer1");
  });
});

describe("first correct wins", () => {
  it("gives two simultaneous correct guesses one winner", async () => {
    await playing(h, 3);

    const results = await Promise.all([
      rejection(h.engine.guess(1, answerName(1))),
      rejection(h.engine.guess(2, answerName(1))),
    ]);

    expect(results).toEqual([null, "ROUND_OVER"]);
    expect(h.view(3).players.map((p) => p.score)).toEqual([1, 0, 0]);
    expect(h.view(3).history).toHaveLength(1);

    await advance(RULES.nextRoundMs);
    expect(h.view(3).round?.number).toBe(2);
    expect(content).toHaveBeenCalledTimes(2);
  });

  it("publishes the result of the round", async () => {
    await playing(h, 2);
    await h.engine.guess(2, "Ahri");
    await advance(2000);
    await h.engine.guess(2, answerName(1));

    expect(h.view(1)).toMatchObject({
      phase: "round_end",
      nextRoundAt: Date.now() + 15_000,
      history: [
        {
          number: 1,
          mode: "splash",
          answer: { name: "Answer1", key: "Key1" },
          results: [
            { playerId: 2, solved: true, elapsedMs: 2000, points: 1, tries: 2 },
            {
              playerId: 1,
              solved: false,
              elapsedMs: null,
              points: 0,
              tries: 0,
            },
          ],
        },
      ],
    });
  });
});

describe("speed scoring", () => {
  const speed = { scoring: "speed", timeLimitSec: 60 } as const;

  it("scores faster solves higher and ends once all have solved", async () => {
    await playing(h, 3, speed);

    await advance(5000);
    await h.engine.guess(1, answerName(1));
    expect(h.view(2).phase).toBe("in_round");
    expect(player(2, 1)).toMatchObject({ solvedInMs: 5000, score: 93 });
    expect(await rejection(h.engine.guess(1, "Ahri"))).toBe("ALREADY_SOLVED");

    await advance(25_000);
    await h.engine.guess(2, answerName(1));
    await advance(29_999);
    await h.engine.guess(3, answerName(1));

    expect(h.view(1).phase).toBe("round_end");
    expect(h.view(1).history[0]?.results.map((r) => r.points)).toEqual([
      93, 60, 20,
    ]);
  });

  it("gives nothing to a player who runs out of time", async () => {
    await playing(h, 2, speed);
    await h.engine.guess(1, answerName(1));

    await advance(60_000);

    expect(h.view(1).phase).toBe("round_end");
    expect(player(1, 2)?.score).toBe(0);
    expect(await rejection(h.engine.guess(2, answerName(1)))).toBe(
      "ROUND_OVER",
    );
  });
});

describe("points for the current round", () => {
  it("are only in the view of the player who scored them", async () => {
    await playing(h, 3, { scoring: "speed", timeLimitSec: 60 });
    expect(h.view(1).me.points).toBeNull();

    await advance(5000);
    await h.engine.guess(1, answerName(1));

    expect(h.view(1).me.points).toBe(93);
    expect(h.view(2).me.points).toBeNull();
  });
});

describe("time limit", () => {
  it("ends an unsolved round with no winner", async () => {
    await playing(h, 2, { timeLimitSec: 60 });

    await advance(60_000);

    expect(h.view(1).phase).toBe("round_end");
    expect(h.view(1).players.map((p) => p.score)).toEqual([0, 0]);
    expect(h.view(1).chat.at(-1)).toMatchObject({ event: "time_up" });
  });

  it("can be turned off, with a ten minute safety net", async () => {
    await playing(h, 2, { timeLimitSec: null });

    expect(h.view(1).round?.endsAt).toBeNull();
    await advance(599_000);
    expect(h.view(1).phase).toBe("in_round");
    await advance(1000);
    expect(h.view(1).phase).toBe("round_end");
  });

  it("does not skip a round when an earlier limit passes", async () => {
    await playing(h, 2, { timeLimitSec: 60 });
    await h.engine.guess(1, answerName(1));
    await advance(RULES.nextRoundMs);
    await openRound(h, 2);

    await advance(55_000);

    expect(h.view(1)).toMatchObject({
      phase: "in_round",
      round: { number: 2 },
    });
  });
});

describe("end of the game", () => {
  it("lists standings after the last round and can return to the lobby", async () => {
    await playing(h, 2, { rounds: 1 });
    await h.engine.guess(2, answerName(1));

    await advance(RULES.nextRoundMs);

    expect(h.view(1)).toMatchObject({
      phase: "game_end",
      endReason: "completed",
      finalStandings: [
        { playerId: 2, score: 1 },
        { playerId: 1, score: 0 },
      ],
    });
    expect(h.view(1).history).toHaveLength(1);

    expect(errorCode(() => h.engine.returnToLobby(2))).toBe("NOT_HOST");
    h.engine.returnToLobby(1);
    expect(h.view(2)).toMatchObject({
      phase: "lobby",
      history: [],
      players: [
        { id: 1, score: 0, ready: false },
        { id: 2, score: 0, ready: false },
      ],
    });
  });
});

describe("the standings on the end screen", () => {
  it("do not change when a player leaves, until the next game", async () => {
    await playing(h, 3, { rounds: 1 });
    await h.engine.guess(2, answerName(1));
    await advance(RULES.nextRoundMs);
    const final = [
      { playerId: 2, nickname: "Player2", score: 1 },
      { playerId: 1, nickname: "Player1", score: 0 },
      { playerId: 3, nickname: "Player3", score: 0 },
    ];
    expect(h.view(1).finalStandings).toEqual(final);

    h.engine.leave(2);

    expect(h.view(1).finalStandings).toEqual(final);
    expect(h.view(1).players.map((p) => p.id)).toEqual([1, 3]);
    h.engine.returnToLobby(1);
    expect(h.view(1).finalStandings).toEqual([]);
  });
});

describe("a game that ends mid-round", () => {
  it("keeps the points already scored in the history", async () => {
    await playing(h, 2, { scoring: "speed" });
    await h.engine.guess(1, answerName(1));

    h.engine.leave(2);

    expect(h.view(1)).toMatchObject({
      phase: "game_end",
      endReason: "not_enough_players",
      history: [{ number: 1, results: [{ playerId: 1, points: 100 }] }],
    });
  });

  it("leaves out a round nobody solved", async () => {
    await playing(h, 2);

    h.engine.leave(2);

    expect(h.view(1).history).toEqual([]);
  });
});

describe("chat", () => {
  const texts = (viewer: number) =>
    h.view(viewer).chat.flatMap((e) => (e.kind === "message" ? [e.text] : []));

  it("hides solvers' messages from players still guessing", async () => {
    await playing(h, 3, { scoring: "speed" });
    h.engine.chat(2, "hmm");
    await h.engine.guess(1, answerName(1));
    h.engine.chat(1, "that was easy");

    expect(texts(1)).toEqual(["hmm", "that was easy"]);
    expect(texts(3)).toEqual(["hmm"]);
    expect(h.view(3).hiddenChatters).toEqual(["Player1"]);
    expect(h.view(1).hiddenChatters).toEqual([]);

    await h.engine.guess(2, answerName(1));
    expect(texts(2)).toEqual(["hmm", "that was easy"]);
  });

  it("shows everything once the round ends", async () => {
    await playing(h, 3, { scoring: "speed", timeLimitSec: 60 });
    await h.engine.guess(1, answerName(1));
    h.engine.chat(1, "that was easy");

    await advance(60_000);

    expect(texts(3)).toEqual(["that was easy"]);
    expect(h.view(3).hiddenChatters).toEqual([]);
  });

  it("keeps the last 50 entries", () => {
    lobby(h, 2);

    for (let n = 1; n <= 60; n++) h.engine.chat(1, `message ${n}`);

    expect(h.view(2).chat).toHaveLength(50);
    expect(texts(2).at(-1)).toBe("message 60");
  });
});

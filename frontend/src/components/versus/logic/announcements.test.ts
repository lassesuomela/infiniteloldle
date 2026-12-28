import { describe, expect, it } from "vitest";
import type { VersusChatEntry, VersusRoomView } from "../../../types/versus";
import { announcement } from "./announcements";
import { player, result, roomView, round, summary } from "../testing/testData";

const chat = (
  id: number,
  event: Extract<VersusChatEntry, { kind: "system" }>["event"],
  nickname: string | null = null,
): VersusChatEntry => ({
  id,
  at: 0,
  kind: "system",
  event,
  nickname,
  round: 1,
});

const said = (
  before: Partial<VersusRoomView>,
  after: Partial<VersusRoomView>,
) => announcement(roomView(before), roomView({ version: 2, ...after }));

describe("announcement", () => {
  it("says nothing for a first snapshot or a different room", () => {
    expect(announcement(null, roomView())).toBe("");
    expect(announcement(roomView({ code: "AAAAAAAA" }), roomView())).toBe("");
  });

  it("says nothing when nothing worth saying changed", () => {
    expect(
      said({}, { players: [player(1, "Player 1"), player(2, "Player 2")] }),
    ).toBe("");
  });

  it("announces a round with its mode and countdown", () => {
    expect(
      said(
        { phase: "preparing_round" },
        {
          phase: "in_round",
          serverNow: 1000,
          round: round({ number: 2, total: 5, mode: "splash", startsAt: 6000 }),
        },
      ),
    ).toBe("Round 2 of 5, Splash art. Starts in 5 seconds.");
  });

  it("announces who won a round and the answer", () => {
    const history = [
      summary(1, [
        result(1, "Player 1"),
        result(2, "Player 2", { solved: true, elapsedMs: 4000, points: 1 }),
      ]),
    ];
    expect(said({ phase: "in_round" }, { phase: "round_end", history })).toBe(
      "Round 1 is over. Player 2 solved it first. The answer was Jinx.",
    );
    expect(
      said(
        { phase: "in_round" },
        {
          phase: "round_end",
          history: [summary(1, [result(1, "Player 1")])],
        },
      ),
    ).toBe("Round 1 is over. Nobody solved it. The answer was Jinx.");
  });

  it("announces the end of the game", () => {
    expect(
      said(
        { phase: "round_end" },
        {
          phase: "game_end",
          finalStandings: [{ playerId: 2, nickname: "Player 2", score: 3 }],
        },
      ),
    ).toBe("Game over. Player 2 wins with 3 points.");
    expect(said({ phase: "round_end" }, { phase: "game_end" })).toBe(
      "Game over. No winner.",
    );
  });

  it("announces a pause and the resume", () => {
    const pause = {
      since: 0,
      resumesAt: 30_000,
      waitingFor: [{ playerId: 2, nickname: "Player 2", until: 30_000 }],
    };
    expect(said({}, { pause })).toBe("Game paused. Player 2 lost connection.");
    expect(said({ pause }, {})).toBe("Game resumed.");
  });

  it("reads out new events from the chat, but not the ones it has said", () => {
    const before = { chat: [chat(1, "joined", "Player 2")] };
    expect(
      said(before, {
        chat: [
          chat(1, "joined", "Player 2"),
          chat(2, "solved", "Player 2"),
          chat(3, "round_started"),
        ],
      }),
    ).toBe("Player 2 solved round 1.");
  });

  it("tells the player about their own guesses and solve", () => {
    const wrong = {
      guess: "Ahri",
      correct: false,
      feedback: { itemId: 1, name: "x" },
    };
    expect(
      said({}, { me: { id: 1, guesses: [wrong], answer: null, points: null } }),
    ).toBe("Ahri is not it.");
    expect(
      said(
        { me: { id: 1, guesses: [wrong], answer: null, points: null } },
        {
          me: {
            id: 1,
            guesses: [wrong],
            answer: { name: "Jinx", key: "Jinx", title: null },
            points: 1,
          },
        },
      ),
    ).toBe("You solved it, for 1 point.");
  });
});

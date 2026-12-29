import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { VersusRoomView } from "../../../../types/versus";
import { renderWithStore } from "../../../games/testStore";
import GameScreen from "./GameScreen";
import { result, roomView, round, summary } from "../../testing/testData";
import { fakeSend } from "../../testing/testSend";
import type { VersusPicture } from "../../connection/versusReducer";

afterEach(cleanup);

const solved = (elapsedMs: number, points: number, total: number) => ({
  solved: true,
  elapsedMs,
  points,
  total,
});

const speed = [
  summary(2, [
    result(1, "Player 1", { total: 240 }),
    result(2, "Player 2", { total: 210 }),
    result(3, "Player 3", { total: 180 }),
  ]),
  summary(
    3,
    [
      result(2, "Player 2", solved(18_000, 100, 310)),
      result(1, "Player 1", solved(44_000, 40, 280)),
      result(3, "Player 3", { tries: 7, total: 180 }),
    ],
    {
      mode: "splash",
      answer: { name: "Kai'Sa", key: "Kaisa", title: "Daughter of the Void" },
    },
  ),
];

function setup(
  overrides: Partial<VersusRoomView> = {},
  picture: VersusPicture | null = null,
) {
  const view = roomView({
    phase: "round_end",
    round: round({ number: 3, mode: "splash" }),
    nextRoundAt: 5000,
    history: speed,
    ...overrides,
  });
  renderWithStore(
    <GameScreen
      view={view}
      asset={null}
      picture={picture}
      isReconnecting={false}
      onLeave={() => {}}
      send={fakeSend().send}
      now={1000}
      chat={null}
    />,
  );
}

const rowOf = (name: string) =>
  within(screen.getByRole("table")).getByText(name).closest("tr");

describe("round result with speed scoring", () => {
  it("shows the answer's own picture, not the room's altered one", () => {
    setup(
      {
        history: speed.map((made) =>
          made.number === 3
            ? {
                ...made,
                answer: { ...made.answer, image: "Kaisa_1.webp" },
              }
            : made,
        ),
      },
      {
        roundId: "round-1",
        assetId: "asset-1",
        stage: 23,
        blur: 0,
        src: "data:image/webp;base64,GREY_AND_UPSIDE_DOWN",
      },
    );
    expect(screen.getByAltText("Kai'Sa")).toHaveAttribute(
      "src",
      "/splash_arts/Kaisa_1.webp",
    );
  });

  it("shows the answer, the fastest solver and the standings", () => {
    setup();

    expect(screen.getByRole("heading", { name: "Kai'Sa" })).toBeInTheDocument();
    expect(
      screen.getByText("Splash art · Daughter of the Void"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Player 2 solved it first, in 18 s"),
    ).toBeInTheDocument();
    expect(rowOf("Player 2")).toHaveTextContent(
      "1▲1Player 2Solved, 1st0:18+100310",
    );
    expect(rowOf("Player 1")).toHaveTextContent(
      "2▼1Player 1youSolved, 2nd0:44+40280",
    );
    expect(rowOf("Player 3")).toHaveTextContent(
      "3–Player 3Not solved · 7 tries–0180",
    );
    expect(screen.getByText("Next round in 4 s")).toBeInTheDocument();
  });

  it("says when nobody got it", () => {
    setup({
      history: [summary(3, [result(1, "Player 1"), result(2, "Player 2")])],
    });
    expect(
      screen.getByRole("heading", { name: "Nobody got it" }),
    ).toBeInTheDocument();
    expect(screen.getByText("The answer was Jinx")).toBeInTheDocument();
  });

  it("leads to the final results after the last round", () => {
    setup({ round: round({ number: 10 }) });
    expect(screen.getByText("Final results in 4 s")).toBeInTheDocument();
  });

  it("shows the results for 15 seconds", () => {
    setup({ nextRoundAt: 8500 });
    expect(screen.getByText("Next round in 8 s")).toBeInTheDocument();
    const bar = document.querySelector(".vs-progress > div");
    expect(bar).toHaveStyle({ width: "50%" });
  });

  it("has no countdown while paused", () => {
    setup({ nextRoundAt: null });
    expect(screen.queryByText(/ in \d s/)).toBeNull();
  });
});

describe("round result when the first correct guess wins", () => {
  const settings = { ...roomView().settings, scoring: "first" as const };
  const wonBy = (winner: number) => [
    summary(3, [
      result(1, "Player 1", winner === 1 ? solved(26_000, 1, 3) : { total: 3 }),
      result(2, "Player 2", winner === 2 ? solved(26_000, 1, 1) : { total: 1 }),
    ]),
  ];

  it("congratulates the winner", () => {
    setup({ settings, history: wonBy(1) });
    expect(
      screen.getByRole("heading", { name: "You got it first!" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Solved in 26 s")).toBeInTheDocument();
    expect(screen.getByText("+1 point")).toBeInTheDocument();
    expect(document.querySelector(".vs-victory")).not.toHaveClass(
      "vs-victory--lost",
    );
  });

  it.each([
    ["splash", "/splash_arts/Jinx_3.webp"],
    ["ability", "/abilities/Jinx_3.webp"],
  ] as const)("shows the %s picture itself", (mode, src) => {
    const history = wonBy(2).map((made) => ({
      ...made,
      mode,
      answer: { ...made.answer, image: "Jinx_3.webp" },
    }));
    setup({ settings, history });
    expect(screen.getByAltText("Jinx")).toHaveAttribute("src", src);
    expect(screen.getByText("the Loose Cannon")).toBeInTheDocument();
  });

  it("shows the champion where the answer has no picture of its own", () => {
    setup({ settings, history: wonBy(2) });
    expect(screen.getByAltText("Jinx")).toHaveAttribute(
      "src",
      "/champions/Jinx.webp",
    );
  });

  it("names the winner to the others", () => {
    setup({ settings, history: wonBy(2) });
    expect(document.querySelector(".vs-victory")).toHaveClass(
      "vs-victory--lost",
    );
    expect(
      screen.getByRole("heading", { name: "Player 2 got it first" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("+1 point")).toBeNull();
    expect(screen.getByText("Solved in 26 s")).toBeInTheDocument();
    expect(screen.queryByText(/now has/)).toBeNull();
  });

  it("says when nobody got it", () => {
    setup({ settings, history: wonBy(0) });
    expect(
      screen.getByRole("heading", { name: "Nobody got it" }),
    ).toBeInTheDocument();
  });
});

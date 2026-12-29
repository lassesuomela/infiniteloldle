import { act, cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  VersusGuess,
  VersusMode,
  VersusRoomView,
  VersusRoundAsset,
} from "../../../../types/versus";
import api from "../../../../utils/api";
import { toggleMonochrome } from "../../../../store/monochromeSlice";
import { toggleRandomRotate } from "../../../../store/randomRotateSlice";
import { createTestStore, renderWithStore } from "../../../games/testStore";
import GameScreen from "./GameScreen";
import type { VersusPicture } from "../../connection/versusReducer";
import { player, roomView, round } from "../../testing/testData";
import { fakeSend } from "../../testing/testSend";

vi.mock("../../../../utils/api");

beforeEach(() => {
  localStorage.clear();
  vi.mocked(api.get).mockImplementation(async (url) => ({
    data:
      url === "/champions"
        ? {
            status: "success",
            champions: ["Ahri", "Jinx", "Evelynn"].map((name) => ({
              value: name,
              image: name,
            })),
          }
        : {
            status: "success",
            items: [{ value: "Void Staff" }, { value: "Zeal" }],
          },
  }));
});

afterEach(cleanup);

const championFeedback = (name: string) => ({
  properties: [
    {
      guessedChampion: name,
      championKey: name,
      resource: "Mana",
      gender: 2,
      position: "Bottom",
      rangeType: "Ranged",
      region: "Ionia",
      releaseYear: "2011",
      genre: "Marksman",
      damageType: "Physical",
    },
    {
      sameResource: true,
      sameGender: true,
      sameReleaseYear: "<" as const,
      samePosition: false,
      sameRangeType: true,
      sameRegion: false,
      sameGenre: true,
      sameDamageType: false,
    },
  ] as const,
});

const guess = (
  name: string,
  feedback: unknown = { championKey: name, name },
): VersusGuess => ({
  guess: name,
  correct: false,
  feedback: feedback as VersusGuess["feedback"],
});

const image = (mode: VersusMode): VersusRoundAsset => ({
  roundId: "round-1",
  mode,
  asset: {
    kind: "sealed",
    id: "asset-1",
    stages: 24,
    maxBlur: 0.026,
    iv: "iv",
    data: "data",
  },
});

const stage = (number: number, blur = 0.01): VersusPicture => ({
  roundId: "round-1",
  assetId: "asset-1",
  stage: number,
  blur,
  src: `data:image/webp;base64,STAGE${number}`,
});

const playing = (
  overrides: Partial<VersusRoomView> = {},
  mode: VersusMode = "splash",
): VersusRoomView =>
  roomView({
    phase: "in_round",
    round: round({ mode, number: 3, startsAt: 0, endsAt: 90_000 }),
    players: [
      player(1, "Player 1", { isHost: true, score: 240, tries: 2 }),
      player(2, "Player 2", { score: 310, solvedInMs: 18_000 }),
      player(3, "Player 3", { score: 90, tries: 1 }),
      player(4, "Player 4", { status: "disconnected" }),
    ],
    ...overrides,
  });

async function setup(
  view: VersusRoomView,
  now = 38_000,
  asset: VersusRoundAsset | null = image(view.round?.mode ?? "splash"),
  reply?: Parameters<typeof fakeSend>[0],
  {
    picture = asset?.asset.kind === "sealed" ? stage(2) : null,
    isReconnecting = false,
    store = createTestStore(),
  }: {
    picture?: VersusPicture | null;
    isReconnecting?: boolean;
    store?: ReturnType<typeof createTestStore>;
  } = {},
) {
  const { send, calls } = fakeSend(reply);
  const rendered = renderWithStore(
    <GameScreen
      view={view}
      asset={asset}
      picture={picture}
      isReconnecting={isReconnecting}
      send={send}
      now={now}
      onLeave={() => {}}
      chat={null}
    />,
    store,
  );
  // Lets the guess options load.
  await act(async () => {});
  return { user: userEvent.setup(), calls, ...rendered };
}

const choose = async (
  user: ReturnType<typeof userEvent.setup>,
  name: string,
) => {
  await user.type(screen.getByRole("combobox"), name);
  await user.click(screen.getByRole("option", { name: new RegExp(name) }));
  await user.click(screen.getByRole("button", { name: "Guess" }));
};

describe("before a round", () => {
  it("says it is loading until there is a round", async () => {
    await setup(roomView({ phase: "preparing_round" }), 0, null);
    expect(screen.getByText("Loading the round…")).toBeInTheDocument();
  });

  it("waits for the others to load", async () => {
    await setup(
      roomView({
        phase: "preparing_round",
        round: round({ mode: "splash", startsAt: null, endsAt: null }),
      }),
      0,
    );
    expect(screen.getByText("Waiting for everyone…")).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /splash/ })).toBeNull();
  });

  it("counts down without showing the image", async () => {
    await setup(
      playing({
        round: round({ mode: "splash", number: 3, startsAt: 40_000 }),
      }),
      38_000,
    );
    expect(screen.getByRole("timer", { name: "Starts in" })).toHaveTextContent(
      "2",
    );
    expect(
      screen.getByRole("heading", { name: "Round 3 of 10" }),
    ).toBeInTheDocument();
    expect(screen.queryByAltText("Champion splash art.")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
  });
});

describe("a round in progress", () => {
  it("shows the round, the time left and everyone's state", async () => {
    await setup(playing());

    expect(screen.getByText("Round 3")).toBeInTheDocument();
    expect(screen.getByText("Speed scoring")).toBeInTheDocument();
    expect(screen.getByRole("timer", { name: "Time left" })).toHaveTextContent(
      "0:52",
    );
    const scores = screen.getByRole("list", { name: "Scoreboard" });
    const card = (name: string) =>
      within(within(scores).getByText(name).closest("li") as HTMLElement);
    expect(
      card("Player 1").getByText("Guessing · 2 tries"),
    ).toBeInTheDocument();
    expect(card("Player 2").getByText("Solved · 18 s")).toBeInTheDocument();
    expect(card("Player 3").getByText("Guessing · 1 try")).toBeInTheDocument();
    expect(card("Player 4").getByText("Disconnected")).toBeInTheDocument();
    expect(card("Player 2").getByText("310")).toBeInTheDocument();
    expect(
      screen.getByText("Player 2 solved it in 18 s · 1 of 3 done"),
    ).toBeInTheDocument();
  });

  it("freezes the timer while paused", async () => {
    await setup(
      playing({
        pause: { since: 30_000, resumesAt: 60_000, waitingFor: [] },
      }),
      55_000,
    );
    expect(screen.getByRole("timer", { name: "Time left" })).toHaveTextContent(
      "1:00",
    );
    expect(screen.getByText("Timer paused at")).toBeInTheDocument();
  });

  it("only says paused when there is no time to stop", async () => {
    await setup(
      playing({
        round: round({ mode: "splash", startsAt: 0, endsAt: null }),
        pause: { since: 30_000, resumesAt: 60_000, waitingFor: [] },
      }),
    );
    expect(screen.getByText("Paused")).toBeInTheDocument();
    expect(screen.queryByText("No time limit")).toBeNull();
    expect(screen.queryByText("Timer paused at")).toBeNull();
  });

  it("has no clock without a time limit", async () => {
    await setup(
      playing({
        round: round({ mode: "splash", startsAt: 0, endsAt: null }),
      }),
    );
    expect(screen.getByText("No time limit")).toBeInTheDocument();
    expect(screen.queryByRole("timer")).toBeNull();
  });

  it("blurs the sharpest stage it has down smoothly, by the clock", async () => {
    // 22.5 s is a third of the 67.5 s it takes to sharpen: the picture should
    // look blurred by 2/3 of 0.026 of its width, and stage 2 has 0.01.
    await setup(playing(), 22_500);
    const splash = screen.getByAltText("Champion splash art.");
    expect(splash).toHaveAttribute("src", "data:image/webp;base64,STAGE2");
    const target = (0.026 * 2) / 3;
    const extra = Math.sqrt(target ** 2 - 0.01 ** 2) * 100;
    expect(splash.style.filter).toBe(`blur(${extra.toFixed(3)}cqw)`);
    const bar = document.querySelector<HTMLElement>(
      ".vs-sharpening .vs-progress > div",
    );
    expect(parseFloat(bar?.style.width ?? "")).toBeCloseTo(100 / 3);
  });

  it("adds no blur once the stage is as sharp as the clock", async () => {
    await setup(playing(), 60_000, image("splash"), undefined, {
      picture: stage(20, 0.01),
    });
    expect(screen.getByAltText("Champion splash art.").style.filter).toBe(
      "blur(0.000cqw)",
    );
  });

  it("adds no smoothing blur to blocky pictures, and keeps their edges", async () => {
    const view = playing();
    await setup(
      { ...view, settings: { ...view.settings, blur: "blocky" } },
      22_500,
    );
    const splash = screen.getByAltText("Champion splash art.");
    expect(splash.style.filter).toBe("blur(0.000cqw)");
    expect(splash.closest(".vs-image__frame")).toHaveClass(
      "vs-image__frame--blocky",
    );
  });

  it("renders the sharp stage of a blocky round smoothly", async () => {
    const view = playing();
    await setup(
      { ...view, settings: { ...view.settings, blur: "blocky" } },
      60_000,
      image("splash"),
      undefined,
      { picture: stage(23, 0) },
    );
    expect(
      screen.getByAltText("Champion splash art.").closest(".vs-image__frame"),
    ).not.toHaveClass("vs-image__frame--blocky");
  });

  it("only smooths pictures that have a smooth blur", async () => {
    await setup(playing(), 22_500);
    expect(
      screen.getByAltText("Champion splash art.").closest(".vs-image__frame"),
    ).not.toHaveClass("vs-image__frame--blocky");
  });

  it("leaves the picture as the server made it, whatever the player's own settings", async () => {
    const store = createTestStore();
    store.dispatch(toggleMonochrome());
    store.dispatch(toggleRandomRotate());
    await setup(playing(), 22_500, image("splash"), undefined, { store });
    const splash = screen.getByAltText("Champion splash art.");
    expect(splash.style.transform).toBe("");
    expect(splash.style.filter).not.toContain("grayscale");
  });

  it("shows no picture before the first stage opens", async () => {
    await setup(playing(), 38_000, image("splash"), undefined, {
      picture: null,
    });
    expect(screen.queryByAltText("Champion splash art.")).toBeNull();
  });

  it("hides the picture while the game is paused", async () => {
    await setup(
      playing({
        pause: { since: 30_000, resumesAt: 60_000, waitingFor: [] },
      }),
      55_000,
    );
    expect(screen.queryByAltText("Champion splash art.")).toBeNull();
    expect(document.body.innerHTML).not.toContain("STAGE2");
    expect(screen.getByText("Picture hidden while paused")).toBeInTheDocument();
  });

  it("hides the picture while our own connection is lost", async () => {
    await setup(playing(), 38_000, image("splash"), undefined, {
      isReconnecting: true,
    });
    expect(document.body.innerHTML).not.toContain("STAGE2");
    expect(screen.getByText("Picture hidden while paused")).toBeInTheDocument();
  });

  it("shows own guesses newest first and offers the rest", async () => {
    const { user } = await setup(
      playing({
        me: {
          id: 1,
          guesses: [guess("Ahri"), guess("Evelynn")],
          answer: null,
          points: null,
        },
      }),
    );
    expect(
      screen
        .getAllByRole("img", { name: /^(Ahri|Evelynn)$/ })
        .map((img) => img.getAttribute("alt")),
    ).toEqual(["Evelynn", "Ahri"]);

    await user.click(screen.getByRole("combobox"));

    expect(screen.getAllByRole("option")).toHaveLength(1);
    expect(screen.getByRole("option")).toHaveTextContent("Jinx");
  });

  it("sends a guess", async () => {
    const { user, calls } = await setup(playing());
    await choose(user, "Jinx");
    expect(calls).toContainEqual(["guess:submit", { guess: "Jinx" }]);
    // Rows only come from the server.
    expect(screen.queryByRole("img", { name: "Jinx" })).toBeNull();
  });

  it("empties the picker after a guess and keeps focus there", async () => {
    const { user } = await setup(playing());
    await choose(user, "Jinx");

    expect(screen.getByRole("combobox")).toHaveFocus();
    expect(screen.queryByText("Jinx")).toBeNull();
    expect(screen.getByRole("button", { name: "Guess" })).toBeDisabled();
  });

  it("offers another try when the list to guess from won't load", async () => {
    vi.mocked(api.get).mockRejectedValueOnce(new Error("offline"));
    const { user } = await setup(playing());
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Couldn't load the list to guess from.",
    );
    expect(screen.queryByRole("combobox")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("combobox")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it.each([
    ["ALREADY_GUESSED", "You already guessed that."],
    ["UNKNOWN_GUESS", "Nothing found with that name."],
    ["ROUND_OVER", "The round is over."],
    ["PAUSED", "The game is paused."],
    ["RATE_LIMITED", "Slow down a little."],
  ] as const)("explains %s", async (error, text) => {
    const { user } = await setup(playing(), 38_000, image("splash"), {
      ok: false,
      error,
    });
    await choose(user, "Jinx");
    expect(screen.getByRole("alert")).toHaveTextContent(text);
  });

  it.each<[VersusMode, string, VersusGuess, string, VersusRoundAsset]>([
    [
      "splash",
      "Whose splash art is this?",
      guess("Ahri"),
      "/champions/Ahri.webp",
      image("splash"),
    ],
    [
      "ability",
      "Whose ability is this?",
      guess("Ahri"),
      "/champions/Ahri.webp",
      image("ability"),
    ],
    [
      "item",
      "Which item is this?",
      guess("Zeal", { itemId: 3086, name: "Zeal" }),
      "/items/3086.webp",
      image("item"),
    ],
    [
      "oldItem",
      "Which legacy item is this?",
      guess("Zeal", { itemId: "zeal", name: "Zeal" }),
      "/old_items/zeal.webp",
      image("oldItem"),
    ],
  ])("plays a %s round", async (mode, heading, made, src, asset) => {
    await setup(
      playing(
        { me: { id: 1, guesses: [made], answer: null, points: null } },
        mode,
      ),
      38_000,
      asset,
    );
    expect(screen.getByRole("heading", { name: heading })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: made.guess })).toHaveAttribute(
      "src",
      src,
    );
    expect(screen.getByRole("combobox")).toBeEnabled();
  });

  it("compares champions", async () => {
    await setup(
      playing(
        {
          me: {
            id: 1,
            guesses: [guess("Ahri", championFeedback("Ahri"))],
            answer: null,
            points: null,
          },
        },
        "champion",
      ),
      38_000,
      { roundId: "round-1", mode: "champion", asset: { kind: "none" } },
    );
    expect(
      screen.getByRole("heading", { name: "Start guessing your champion" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Only you see your comparisons"),
    ).toBeInTheDocument();
    expect(screen.getByText("Ionia")).toBeInTheDocument();
    expect(screen.getByText("Gender")).toBeInTheDocument();
  });

  it("shows the solved card instead of the form", async () => {
    await setup(
      playing({
        players: [
          player(1, "Player 1", { solvedInMs: 14_000, tries: 4 }),
          player(2, "Player 2"),
          player(3, "Player 3"),
        ],
        me: {
          id: 1,
          guesses: [],
          answer: { name: "Jinx", key: "Jinx", title: "the Loose Cannon" },
          points: 93,
        },
      }),
    );
    expect(
      screen.getByRole("heading", { name: "Solved!" }),
    ).toBeInTheDocument();
    expect(screen.getByText("the Loose Cannon")).toBeInTheDocument();
    expect(screen.getByText("Solved in 14 s · 4 tries")).toBeInTheDocument();
    expect(screen.getByText("+93 points · 1st to solve")).toBeInTheDocument();
    expect(screen.getByText("Waiting for 2 players")).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).toBeNull();
  });
});

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import api from "../../../../utils/api";
import ClueBox, { type ClueEndpoint } from "./ClueBox";

vi.mock("../../../../utils/api");

const endpoints: ClueEndpoint[] = [
  {
    endpoint: "/clue/champion/ability",
    type: "ability",
    label: "Ability Clue",
    thresholdKey: "abilityClueThreshold",
  },
];

const show = (guessCount: number) =>
  render(
    <ClueBox
      guessCount={guessCount}
      gameType="champion"
      clueEndpoints={endpoints}
    />,
  );

describe("ClueBox", () => {
  beforeEach(() => {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        status: "success",
        config: { clue: { champion: { abilityClueThreshold: 5 } } },
      },
    });
  });

  afterEach(() => {
    cleanup();
    vi.resetAllMocks();
  });

  it("is there from the start for a player who comes back to a round", async () => {
    show(3);

    expect(
      screen.getByRole("button", { name: "Ability Clue (… more)" }),
    ).toBeDisabled();
    expect(
      await screen.findByRole("button", { name: "Ability Clue (2 more)" }),
    ).toBeDisabled();
  });

  it("stays away until the second guess", async () => {
    show(1);
    await vi.waitFor(() => expect(api.get).toHaveBeenCalled());

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("unlocks a clue at its threshold", async () => {
    show(5);

    expect(
      await screen.findByRole("button", { name: "Show Ability Clue" }),
    ).toBeEnabled();
  });
});

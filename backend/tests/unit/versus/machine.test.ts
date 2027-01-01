import { moveTo } from "../../../services/versus/machine";
import type { VersusPhase } from "../../../types/versus";
import { errorCode } from "../../helpers/versus";

const phases: VersusPhase[] = [
  "lobby",
  "preparing_round",
  "in_round",
  "round_end",
  "game_end",
];

const legal = new Set([
  "lobby>preparing_round",
  "preparing_round>in_round",
  "preparing_round>game_end",
  "in_round>round_end",
  "in_round>game_end",
  "round_end>preparing_round",
  "round_end>game_end",
  "game_end>lobby",
]);

describe("versus phases", () => {
  it.each(phases.flatMap((from) => phases.map((to) => [from, to] as const)))(
    "%s to %s",
    (from, to) => {
      const room = { phase: from };
      const allowed = legal.has(`${from}>${to}`);

      expect(errorCode(() => moveTo(room, to))).toBe(
        allowed ? null : "INVALID_STATE",
      );
      expect(room.phase).toBe(allowed ? to : from);
    },
  );
});

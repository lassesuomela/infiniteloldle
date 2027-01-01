import type { VersusPhase } from "../../types/versus";
import { VersusError } from "../errors";

const TRANSITIONS: Record<VersusPhase, VersusPhase[]> = {
  lobby: ["preparing_round"],
  preparing_round: ["in_round", "game_end"],
  in_round: ["round_end", "game_end"],
  round_end: ["preparing_round", "game_end"],
  game_end: ["lobby"],
};

/**
 * Changes the room phase along the allowed transitions only.
 *
 * @throws {VersusError} `INVALID_STATE` for any other move.
 */
export function moveTo(room: { phase: VersusPhase }, next: VersusPhase): void {
  if (!TRANSITIONS[room.phase].includes(next)) {
    throw new VersusError("INVALID_STATE");
  }
  room.phase = next;
}

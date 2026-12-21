import { logger } from "../../configs/logger";
import { abilityMode } from "../modes/ability";
import { championMode } from "../modes/champion";
import { itemMode } from "../modes/item";
import { oldItemMode } from "../modes/oldItem";
import { splashMode } from "../modes/splash";
import type { GameMode, LoadedTarget, RoundAsset } from "../modes/types";
import { pickRandom } from "../random";
import type { VersusFeedback, VersusMode } from "../../types/versus";

/** A round's content: the mode's pick, the target guesses are checked against, and the picture. */
export type Content = {
  mode: VersusMode;
  // The id the mode's progress picked, so it isn't picked again.
  pickedId: number;
  targetRef: number;
  target: LoadedTarget<VersusFeedback>;
  asset: RoundAsset;
};

/** What this game has already used, so a round doesn't repeat a target or answer. */
export type Used = {
  targets: Partial<Record<VersusMode, number[]>>;
  answers: string[];
};

const MODES: Record<VersusMode, GameMode<VersusFeedback>> = {
  champion: championMode,
  splash: splashMode,
  ability: abilityMode,
  item: itemMode,
  oldItem: oldItemMode,
};

const ATTEMPTS = 5;

/** Loads a mode's target by ref. Resolves `null` when it no longer exists. */
export const loadTarget = (mode: VersusMode, targetRef: number) =>
  MODES[mode].loadTarget(targetRef);

async function pickContent(mode: VersusMode, used: Used): Promise<Content> {
  const { progress } = MODES[mode];
  const ids = await progress.allIds();
  const usedIds = used.targets[mode] ?? [];
  const fresh = ids.filter((id) => !usedIds.includes(id));
  const pickedId = pickRandom(fresh.length > 0 ? fresh : ids);
  if (pickedId === undefined) throw new Error("No targets");

  const next = await progress.prepareTarget(pickedId);
  const targetRef = next.targetVariantId ?? next.targetId;
  const target = await loadTarget(mode, targetRef);
  if (!target?.answer.name) throw new Error("Target is incomplete");
  return { mode, pickedId, targetRef, target, asset: await target.asset() };
}

/**
 * Picks a mode and target for a new round. Each failed attempt is retried, and so is
 * an answer this game has already used. If only repeats came back, the last one is
 * returned rather than failing.
 *
 * @throws {Error} when no attempt produced any content.
 */
export async function loadContent(
  modes: VersusMode[],
  used: Used,
): Promise<Content> {
  let repeat: Content | null = null;
  let failure: unknown;
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const mode = pickRandom(modes);
    if (!mode) break;
    try {
      // Each retry only runs if the pick before it failed.
      // oxlint-disable-next-line no-await-in-loop
      const content = await pickContent(mode, used);
      if (!used.answers.includes(content.target.answer.name)) return content;
      repeat = content;
    } catch (err) {
      failure = err;
      logger.warn({ err, mode }, "Versus round pick failed");
    }
  }
  if (repeat) return repeat;
  throw new Error("Could not load a versus round", { cause: failure });
}

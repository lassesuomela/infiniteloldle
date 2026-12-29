import { applyUpdate, overTheWire } from "./helpers/versusClient";
import type Sharp from "sharp";
import { prisma } from "../models/v2/prismaClient";
import * as championRepo from "../models/v2/champion";
import * as itemRepo from "../models/v2/item";
import * as oldItemRepo from "../models/v2/oldItem";
import * as content from "../services/versus/content";
import { createVersusEngine } from "../services/versus/engine";
import { RULES } from "../services/versus/room";
import {
  VERSUS_MODES,
  type VersusMode,
  type VersusRoomView,
  type VersusRoundAsset,
} from "../types/versus";
import { defined } from "./helpers/defined";

// CI has no game images, and only the rows behind a round matter here.
jest.mock("../services/images", () => ({
  readImage: jest.fn(async () => {
    const sharp = jest.requireActual<typeof Sharp>("sharp");
    return sharp({
      create: { width: 32, height: 24, channels: 3, background: "#888" },
    })
      .webp()
      .toBuffer();
  }),
}));

const ASSET_KINDS = {
  champion: "none",
  splash: "sealed",
  ability: "sealed",
  item: "sealed",
  oldItem: "sealed",
} satisfies Record<VersusMode, string>;

const names = async (mode: VersusMode): Promise<string[]> => {
  if (mode === "item") return itemRepo.findAllNames();
  if (mode === "oldItem") return oldItemRepo.findAllNames();
  return (await championRepo.findAllNamesAndKeys()).map((c) => defined(c.name));
};

async function until(condition: () => boolean): Promise<void> {
  const deadline = Date.now() + 5000;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error("Timed out waiting");
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

afterAll(async () => {
  await prisma.$disconnect();
});

const MODIFIED = {
  monochrome: true,
  flipped: true,
  simpleResource: true,
  blur: "blocky",
} as const;

describe.each(VERSUS_MODES)("a versus round in %s mode", (mode) => {
  it.each([
    ["by default", {}],
    ["with every modifier", MODIFIED],
  ])(
    "takes a wrong and a right guess against seed data %s",
    async (_label, modifiers) => {
      jest.replaceProperty(RULES, "countdownMs", 0);
      const load = jest.spyOn(content, "loadContent");
      const views = new Map<number, VersusRoomView>();
      const assets: VersusRoundAsset[] = [];
      const engine = createVersusEngine({
        state: (userId, update) =>
          views.set(
            userId,
            applyUpdate(views.get(userId), overTheWire(update)),
          ),
        asset: (_userId, payload) => assets.push(payload),
        stage: () => undefined,
        removed: () => undefined,
      });
      const view = () => defined(views.get(1));

      const { roomCode } = engine.create({ id: 1, nickname: "Host" });
      engine.join({ id: 2, nickname: "Guest" }, roomCode);
      engine.updateSettings(1, { modes: [mode], ...modifiers });
      engine.start(1, true);
      await until(() => assets.length === 2);
      const roundId = defined(assets[0]).roundId;
      engine.roundReady(1, roundId);
      engine.roundReady(2, roundId);
      await until(() => view().phase === "in_round");

      const loaded = await defined(load.mock.results[0]).value;
      const answer = loaded.target.answer.name;
      const wrong = defined(
        (await names(mode)).find((name) => name !== answer),
      );

      await expect(engine.guess(1, wrong)).resolves.toEqual({ correct: false });
      const feedback = defined(view().me.guesses[0]).feedback;
      expect(feedback).toMatchObject(
        mode === "champion"
          ? { properties: [{ guessedChampion: wrong }, expect.anything()] }
          : { name: wrong },
      );
      if (mode === "champion" && "simpleResource" in modifiers) {
        expect(JSON.stringify(feedback)).toMatch(
          /"resource":"(Mana|Manaless)"/,
        );
      }
      await expect(engine.guess(1, answer)).resolves.toEqual({ correct: true });

      expect(view()).toMatchObject({
        phase: "round_end",
        history: [{ mode, answer: { name: answer } }],
      });
      expect(defined(assets[0]).asset.kind).toBe(ASSET_KINDS[mode]);
      expect(JSON.stringify(assets)).not.toMatch(/itemId|base64/);
      engine.close();
      load.mockRestore();
    },
  );
});

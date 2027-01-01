// The GameRound and GameGuess rows are analysed later, so this reads them back from the
// database after playing every mode.
import { randomBytes } from "crypto";
import { promises as fsp } from "fs";
import request from "supertest";
import app from "../app";
import { prisma } from "../models/v2/prismaClient";
import { defined } from "./helpers/defined";
import { modes } from "./helpers/soloModes";

describe("game round tracking", () => {
  const token = randomBytes(46).toString("base64");
  const auth = `Bearer ${token}`;
  let userId: number;

  const player = async () =>
    defined(await prisma.users.findUnique({ where: { id: userId } }));

  const rounds = (gameType: string) =>
    prisma.gameRound.findMany({
      where: { userId, gameType },
      orderBy: { id: "asc" },
      include: { guesses: { orderBy: { guessNumber: "asc" } } },
    });

  const guess = (route: string, name: string) =>
    request(app).post(route).set("Authorization", auth).send({ guess: name });

  beforeAll(async () => {
    const first = async <T>(row: Promise<T | null>) => defined(await row);
    const champion = await first(prisma.champions.findFirst());
    const user = await prisma.users.create({
      data: {
        token,
        nickname: "RoundTracking",
        timestamp: "1/1/2026",
        currentChampion: champion.id,
        currentItemId: (await first(prisma.items.findFirst())).itemId,
        currentOldItemId: (await first(prisma.old_items.findFirst())).id,
        currentSplashSkinId: (await first(prisma.skins.findFirst())).id,
        currentAbilityId: (await first(prisma.abilities.findFirst())).id,
      },
    });
    userId = user.id;
  });

  afterAll(async () => {
    // Rounds and guesses go with the user.
    await prisma.users.deleteMany({ where: { id: userId } });
    await prisma.$disconnect();
  });

  it.each(modes)(
    "records the $gameType rounds and guesses",
    async ({ gameType, guessRoute, rerollRoute, target }) => {
      const first = await target(await player());

      await guess(guessRoute, first.miss).expect(200);
      await guess(guessRoute, first.answer).expect(200);

      const second = await target(await player());
      const [solved, open, ...rest] = await rounds(gameType);

      expect(rest).toEqual([]);
      expect(solved).toMatchObject({
        targetId: first.targetId,
        targetVariantId: first.targetVariantId,
        status: "solved",
        guessCount: 2,
        endedAt: expect.any(Date),
      });
      expect(
        solved?.guesses.map((row) => ({
          guessNumber: row.guessNumber,
          guessId: row.guessId,
          isCorrect: row.isCorrect,
        })),
      ).toEqual([
        { guessNumber: 1, guessId: first.missId, isCorrect: false },
        { guessNumber: 2, guessId: first.answerId, isCorrect: true },
      ]);
      expect(open).toMatchObject({
        targetId: second.targetId,
        targetVariantId: second.targetVariantId,
        status: "in_progress",
        guessCount: 0,
        endedAt: null,
        guesses: [],
      });

      await request(app)
        .put(rerollRoute)
        .set("Authorization", auth)
        .expect(200);

      const third = await target(await player());
      const after = await rounds(gameType);

      expect(after).toHaveLength(3);
      expect(after[1]).toMatchObject({
        id: open?.id,
        status: "gave_up",
        endedAt: expect.any(Date),
      });
      expect(after[2]).toMatchObject({
        targetId: third.targetId,
        targetVariantId: third.targetVariantId,
        status: "in_progress",
        guessCount: 0,
      });
    },
  );

  it("starts an ability round for a player without an ability", async () => {
    await prisma.gameRound.deleteMany({
      where: { userId, gameType: "ability" },
    });
    await prisma.users.update({
      where: { id: userId },
      data: { currentAbilityId: null },
    });
    // The ability images aren't in git.
    jest.spyOn(fsp, "readFile").mockResolvedValue(Buffer.from("img") as never);

    await request(app)
      .get("/api/ability")
      .set("Authorization", auth)
      .expect(200);

    const all = await rounds("ability");
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({
      targetId: (await player()).currentAbilityId,
      targetVariantId: null,
      status: "in_progress",
      guessCount: 0,
    });
  });
});

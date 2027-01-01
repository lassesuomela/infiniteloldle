// Requests that arrive together all read the same target before any of them ends the round.
import { randomBytes } from "crypto";
import { setTimeout as sleep } from "timers/promises";
import request from "supertest";
import app from "../app";
import redisCache from "../cache/cache";
import type { users } from "../generated/prisma";
import { prisma } from "../models/v2/prismaClient";
import * as userV2 from "../models/v2/user";
import type { Progress } from "../services/modes/types";
import { defined } from "./helpers/defined";
import { modes } from "./helpers/soloModes";

const PARALLEL = 10;

const token = randomBytes(46).toString("base64");
let userId: number;

const player = async () => defined(await userV2.findById(userId));

const rounds = (gameType: string) =>
  prisma.gameRound.findMany({
    where: { userId, gameType },
    orderBy: { id: "asc" },
    include: { guesses: true },
  });

const guess = (route: string, name: string) =>
  request(app)
    .post(route)
    .set("Authorization", `Bearer ${token}`)
    .send({ guess: name });

const reroll = (route: string) =>
  request(app).put(route).set("Authorization", `Bearer ${token}`);

const times = <T>(count: number, make: () => T): T[] =>
  Array.from({ length: count }, make);

// Holds every request until all of them have read the player, then lets them go `gapMs` apart.
function holdUntilAllHaveRead(count: number, gapMs = 0) {
  const findByToken = userV2.findByToken;
  let arrived = 0;
  let release = () => {};
  const everyoneRead = new Promise<void>((resolve) => {
    release = resolve;
  });
  jest.spyOn(userV2, "findByToken").mockImplementation(async (value) => {
    const user = await findByToken(value);
    const place = arrived++;
    if (arrived === count) release();
    await everyoneRead;
    await sleep(place * gapMs);
    return user;
  });
}

// Leaves the player one correct guess away from a prestige, in a pool of two.
async function solveAllButOne(progress: Progress) {
  const [current, solved] = await progress.allIds();
  const pool = [defined(current), defined(solved)] as const;
  jest.spyOn(progress, "allIds").mockResolvedValue([...pool]);
  await progress.markSolved(userId, pool[1], 1);
  const target = await progress.prepareTarget(pool[0]);
  await userV2.updateById(userId, target.update);
}

const statuses = (responses: { status: number }[]) =>
  responses.map((response) => response.status);

beforeEach(async () => {
  const first = async <T>(row: Promise<T | null>) => defined(await row);
  const user = await prisma.users.create({
    data: {
      token,
      nickname: "GuessRace",
      timestamp: "1/1/2026",
      currentChampion: (await first(prisma.champions.findFirst())).id,
      currentItemId: (await first(prisma.items.findFirst())).itemId,
      currentOldItemId: (await first(prisma.old_items.findFirst())).id,
      currentSplashSkinId: (await first(prisma.skins.findFirst())).id,
      currentAbilityId: (await first(prisma.abilities.findFirst())).id,
    },
  });
  userId = user.id;
});

afterEach(async () => {
  jest.restoreAllMocks();
  await prisma.users.deleteMany({ where: { id: userId } });
});

afterAll(() => prisma.$disconnect());

describe.each(modes)(
  "parallel $gameType requests",
  ({ gameType, progress, guessRoute, rerollRoute, target }) => {
    const expectOpenRound = async (
      round: { targetId: number } | undefined,
      user: users,
    ) => {
      const { targetId, targetVariantId } = await target(user);
      expect(round).toMatchObject({
        targetId,
        targetVariantId,
        status: "in_progress",
        guessCount: 0,
      });
    };

    it.each([0, 4])(
      "solve the target once when sent %i ms apart",
      async (gapMs) => {
        const { targetId, answer, miss } = await target(await player());
        await guess(guessRoute, miss).expect(200);

        holdUntilAllHaveRead(PARALLEL, gapMs);
        const responses = await Promise.all(
          times(PARALLEL, () => guess(guessRoute, answer)),
        );

        const user = await player();
        expect(user).toMatchObject({ score: 1, prestige: 0 });
        expect(await progress.solvedIds(userId)).toHaveLength(1);

        const [solved, open, ...rest] = await rounds(gameType);
        expect(rest).toEqual([]);
        expect(solved).toMatchObject({
          targetId,
          status: "solved",
          guessCount: 2,
        });
        expect(solved?.guesses).toHaveLength(2);
        await expectOpenRound(open, user);

        expect(statuses(responses)).toEqual(times(PARALLEL, () => 200));
        for (const { body } of responses) {
          expect(body).toEqual(responses[0]?.body);
          expect(body).toMatchObject({
            status: "success",
            correctGuess: true,
            guessCount: 2,
          });
        }
        expect(await redisCache.getGuessCount(progress.countKey(userId))).toBe(
          0,
        );
      },
    );

    it("prestige once and move to another target", async () => {
      await solveAllButOne(progress);
      const before = await target(await player());

      holdUntilAllHaveRead(PARALLEL);
      const responses = await Promise.all(
        times(PARALLEL, () => guess(guessRoute, before.answer)),
      );

      const user = await player();
      expect(user).toMatchObject({ score: 1, prestige: 1 });
      expect(await progress.solvedIds(userId)).toEqual([]);
      expect((await target(user)).targetId).not.toBe(before.targetId);

      const all = await rounds(gameType);
      expect(all.map((round) => round.status)).toEqual([
        "solved",
        "in_progress",
      ]);
      expect(statuses(responses)).toEqual(times(PARALLEL, () => 200));
    });

    it("count every wrong guess once", async () => {
      const { targetId, miss } = await target(await player());

      holdUntilAllHaveRead(PARALLEL);
      const responses = await Promise.all(
        times(PARALLEL, () => guess(guessRoute, miss)),
      );

      expect(statuses(responses)).toEqual(times(PARALLEL, () => 200));
      const all = await rounds(gameType);
      expect(all).toHaveLength(1);
      expect(all[0]).toMatchObject({
        targetId,
        status: "in_progress",
        guessCount: PARALLEL,
      });
      expect(await redisCache.getGuessCount(progress.countKey(userId))).toBe(
        PARALLEL,
      );
    });

    it("give up the target once", async () => {
      const { miss } = await target(await player());
      await guess(guessRoute, miss).expect(200);

      holdUntilAllHaveRead(PARALLEL);
      const responses = await Promise.all(
        times(PARALLEL, () => reroll(rerollRoute)),
      );

      expect(statuses(responses)).toEqual(times(PARALLEL, () => 200));
      const user = await player();
      expect(user.score).toBe(0);
      const [gaveUp, open, ...rest] = await rounds(gameType);
      expect(rest).toEqual([]);
      expect(gaveUp).toMatchObject({ status: "gave_up", guessCount: 1 });
      await expectOpenRound(open, user);
    });

    it("either solve the target or give it up", async () => {
      const { answer, miss } = await target(await player());
      await guess(guessRoute, miss).expect(200);

      holdUntilAllHaveRead(PARALLEL);
      const responses = await Promise.all(
        times(PARALLEL / 2, () => [
          guess(guessRoute, answer),
          reroll(rerollRoute),
        ]).flat(),
      );

      expect(statuses(responses)).toEqual(times(PARALLEL, () => 200));
      const user = await player();
      const [ended, open, ...rest] = await rounds(gameType);
      expect(rest).toEqual([]);
      expect(ended?.status).toBe(user.score === 1 ? "solved" : "gave_up");
      expect(user.score).toBeLessThanOrEqual(1);
      expect(await progress.solvedIds(userId)).toHaveLength(user.score);
      await expectOpenRound(open, user);
    });
  },
);

it("keeps both points and prestige steps of two modes solved together", async () => {
  const two = modes.filter(({ gameType }) =>
    ["champion", "item"].includes(gameType),
  );
  for (const { progress } of two) await solveAllButOne(progress);
  const before = await player();
  const answers = await Promise.all(two.map(({ target }) => target(before)));

  holdUntilAllHaveRead(two.length);
  await Promise.all(
    two.map(({ guessRoute }, index) =>
      guess(guessRoute, defined(answers[index]).answer).expect(200),
    ),
  );

  expect(await player()).toMatchObject({ score: 2, prestige: 2 });
});

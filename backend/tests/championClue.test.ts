import app from "../app";
import { defined } from "./helpers/defined";
import request from "supertest";
import * as user from "../models/v2/user";
import * as champion from "../models/v2/champion";
import redisCache from "../cache/cache";
import clueConfig from "../configs/clues";

jest.mock("sharp", () => {
  return jest.fn(() => ({
    metadata: jest.fn().mockResolvedValue({
      width: 1000,
      height: 800,
    }),
    extract: jest.fn().mockReturnThis(),
    toBuffer: jest.fn().mockResolvedValue(Buffer.from("fake-image-bytes")),
  }));
});

jest.mock("path", () => ({
  ...jest.requireActual("path"),
  join: jest.fn(() => "/mock/path/to/file.webp"),
}));

describe("Testing champion clue functionality", () => {
  let token = "";

  beforeAll(async () => {
    // Clear Redis before tests
    await redisCache.flush();
  });

  it("Creating user account with nickname defined.", (done) => {
    const body = {
      nickname: "clueTestUser",
    };

    request(app)
      .post("/api/user")
      .send(body)
      .then((res) => {
        expect(res.body.status).toBe("success");
        expect(res.body).toHaveProperty("token");
        token = res.body.token;
        done();
      })
      .catch(done);
  });

  it(`Should not return splash clue when guess count is less than ${clueConfig.champion.splashClueThreshold}`, async () => {
    const res = await request(app)
      .get("/api/clue/champion/splash")
      .set("Authorization", "Bearer " + token);

    expect(res.body.status).toBe("success");
    expect(res.body.clue).toBeNull();
    expect(res.body.message).toBe("Not enough guesses to unlock clue");
  });

  it(`Should not return ability clue when guess count is less than ${clueConfig.champion.abilityClueThreshold}`, async () => {
    const res = await request(app)
      .get("/api/clue/champion/ability")
      .set("Authorization", "Bearer " + token);

    expect(res.body.status).toBe("success");
    expect(res.body.clue).toBeNull();
    expect(res.body.message).toBe("Not enough guesses to unlock clue");
  });

  it("Should increment guess count and return it in response", async () => {
    const userObj = defined(await user.findByToken(token));
    const correctChampion = defined(
      await champion.findById(userObj.currentChampion),
    );

    // Get a different champion to guess wrongly
    const allChampions = await champion.findAllIds();
    const wrongChampion = defined(
      await champion.findById(
        defined(allChampions.find((id) => id !== correctChampion.id)),
      ),
    );

    const body = {
      guess: wrongChampion.name,
    };

    const res = await request(app)
      .post("/api/guess")
      .send(body)
      .set("Authorization", "Bearer " + token);

    expect(res.body.status).toBe("success");
    expect(res.body.correctGuess).toBe(false);
    expect(res.body).toHaveProperty("guessCount");
    expect(res.body.guessCount).toBe(1);
  });

  it(`Should still not return splash clue after ${clueConfig.champion.abilityClueThreshold} guesses but should return ability clue at threshold`, async () => {
    const userObj = defined(await user.findByToken(token));
    const correctChampion = defined(
      await champion.findById(userObj.currentChampion),
    );
    const allChampions = await champion.findAllIds();
    const wrongChampion = defined(
      await champion.findById(
        defined(allChampions.find((id) => id !== correctChampion.id)),
      ),
    );

    // Make enough wrong guesses to reach ability threshold (total will be abilityClueThreshold)
    for (let i = 0; i < clueConfig.champion.abilityClueThreshold - 1; i++) {
      await request(app)
        .post("/api/guess")
        .send({ guess: wrongChampion.name })
        .set("Authorization", "Bearer " + token);
    }

    // Check that splash clue is still not available
    const splashRes = await request(app)
      .get("/api/clue/champion/splash")
      .set("Authorization", "Bearer " + token);

    expect(splashRes.body.status).toBe("success");
    expect(splashRes.body.clue).toBeNull();

    // Check that ability clue IS available
    const abilityRes = await request(app)
      .get("/api/clue/champion/ability")
      .set("Authorization", "Bearer " + token);

    expect(abilityRes.body.status).toBe("success");
    expect(abilityRes.body.clue).not.toBeNull();
    expect(abilityRes.body.clue.type).toBe("ability");
    expect(abilityRes.body.clue.data).toBeDefined();
  });

  it(`Should return splash art clue after ${clueConfig.champion.splashClueThreshold}th guess`, async () => {
    const userObj = defined(await user.findByToken(token));
    const correctChampion = defined(
      await champion.findById(userObj.currentChampion),
    );
    const allChampions = await champion.findAllIds();
    const wrongChampion = defined(
      await champion.findById(
        defined(allChampions.find((id) => id !== correctChampion.id)),
      ),
    );

    // Make enough more wrong guesses to reach splash threshold
    const remainingGuesses =
      clueConfig.champion.splashClueThreshold -
      clueConfig.champion.abilityClueThreshold;
    for (let i = 0; i < remainingGuesses; i++) {
      await request(app)
        .post("/api/guess")
        .send({ guess: wrongChampion.name })
        .set("Authorization", "Bearer " + token);
    }

    // Now splash clue should be available
    const res = await request(app)
      .get("/api/clue/champion/splash")
      .set("Authorization", "Bearer " + token);

    expect(res.body.status).toBe("success");
    expect(res.body.clue).not.toBeNull();
    expect(res.body.clue.type).toBe("splash_art");
    expect(res.body.clue.data).toBeDefined();
    expect(typeof res.body.clue.data).toBe("string"); // base64 string
  });

  it("Fetching clue config without a token returns the default clue config.", async () => {
    const res = await request(app).get("/api/config");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      status: "success",
      config: { clue: clueConfig },
    });
    expect(typeof res.body.config.clue.champion.abilityClueThreshold).toBe(
      "number",
    );
  });

  it("Should return the same clue on subsequent requests", async () => {
    const res1 = await request(app)
      .get("/api/clue/champion/splash")
      .set("Authorization", "Bearer " + token);

    const res2 = await request(app)
      .get("/api/clue/champion/splash")
      .set("Authorization", "Bearer " + token);

    expect(res1.body.status).toBe("success");
    expect(res2.body.status).toBe("success");
    expect(res1.body.clue.data).toBe(res2.body.clue.data);
  });

  afterAll(async () => {
    // Clean up
    await redisCache.flush();
  });
});

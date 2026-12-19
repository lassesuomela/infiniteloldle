import app from "../app";
import { defined } from "./helpers/defined";
import request from "supertest";
import * as user from "../models/v2/user";
import * as champion from "../models/v2/champion";

describe("Testing guessing champs correctly and prestige", () => {
  let token = "";
  it("Creating user account with nickname defined.", (done) => {
    const body = {
      nickname: "jestuser",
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

  let score = 0;
  let prestige = 0;

  it("Get user data", (done) => {
    request(app)
      .get("/api/user")
      .set("Authorization", "Bearer " + token)
      .then((res) => {
        expect(res.body.message).toBe("Token is valid");
        score = res.body.player.score;
        prestige = res.body.player.prestige;
        done();
      })
      .catch(done);
  });

  it("Guessing champion correctly.", async () => {
    const championIds = await champion.findAllIds();

    const guessId = defined(championIds.shift());
    const guessedIds = championIds;

    const championData = defined(await champion.findById(guessId));
    const guess = championData.name;

    const userObj = defined(await user.findByToken(token));

    await user.addSolvedChampions(
      guessedIds.map((championId) => ({
        userId: userObj.id,
        championId,
      })),
    );

    await user.updateById(userObj.id, { currentChampion: guessId });

    const body = {
      guess: guess,
    };

    const data = await user.getSolvedChampionIds(userObj.id);
    expect(data).not.toHaveLength(0);

    const res = await request(app)
      .post("/api/guess")
      .send(body)
      .set("Authorization", "Bearer " + token);

    expect(res.body.status).toBe("success");
    expect(res.body.correctGuess).toBe(true);

    const data1 = await user.getSolvedChampionIds(userObj.id);
    expect(data1).toHaveLength(0);
  });

  it("Get user data after guessing correctly", (done) => {
    request(app)
      .get("/api/user")
      .set("Authorization", "Bearer " + token)
      .then((res) => {
        expect(res.body.message).toBe("Token is valid");
        expect(res.body.player.score).toBeGreaterThan(score);
        expect(res.body.player.prestige).toBeGreaterThan(prestige);
        done();
      })
      .catch(done);
  });
});

import app from "../app";
import { defined } from "./helpers/defined";
import request from "supertest";
import * as item from "../models/v2/item";
import * as user from "../models/v2/user";

describe("Testing guessing item correctly and prestige", () => {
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

  it("Guessing item correctly.", async () => {
    // Get all item IDs
    const items = await item.findAllItemIds();

    const idList = items;
    const guessId = defined(idList.shift());
    const guessedIds = idList;

    // Get item name by id
    const result = defined(await item.findByItemId(guessId));
    const guess = result.name;

    // Get user from token using the new user model
    const userObj = defined(await user.findByToken(token));

    await user.addSolvedItems(
      guessedIds.map((itemId) => ({
        userId: userObj.id,
        itemId,
      })),
    );

    // Set currentItemId to the missing one using the new user model
    await user.updateById(userObj.id, { currentItemId: guessId });

    const body = { guess };

    const res = await request(app)
      .post("/api/item")
      .send(body)
      .set("Authorization", "Bearer " + token);

    expect(res.body.status).toBe("success");
    expect(res.body.correctGuess).toBe(true);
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

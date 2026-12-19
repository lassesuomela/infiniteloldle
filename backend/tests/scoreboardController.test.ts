import app from "../app";
import request from "supertest";

describe("Testing scoreboard routes", () => {
  it("Fetching top 10 players.", (done) => {
    request(app)
      .get("/api/scoreboard")

      .then((res) => {
        expect(res.body.status).toBe("success");
        expect(res.body).toHaveProperty("scores");
        expect(res.body.scores.length).toBeLessThanOrEqual(10);

        done();
      })
      .catch(done);
  });
});

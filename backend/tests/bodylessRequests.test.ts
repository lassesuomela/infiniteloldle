import request from "supertest";
import app from "../app";

describe("requests without a body", () => {
  let token = "";

  beforeAll(async () => {
    const res = await request(app).post("/api/user");
    expect(typeof res.body.token).toBe("string");
    token = res.body.token;
  });

  afterAll(async () => {
    await request(app)
      .delete("/api/user")
      .set("Authorization", "Bearer " + token);
  });

  it("POST /api/user without a body creates a user", async () => {
    const res = await request(app).post("/api/user");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("success");
    expect(typeof res.body.token).toBe("string");
    await request(app)
      .delete("/api/user")
      .set("Authorization", "Bearer " + res.body.token);
  });

  it("PUT /api/user/nickname without a body asks for a nickname", async () => {
    const res = await request(app)
      .put("/api/user/nickname")
      .set("Authorization", "Bearer " + token);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      status: "error",
      message: "Nickname is required",
    });
  });

  it.each(["guess", "splash", "item", "oldItem", "ability"])(
    "POST /api/%s without a body asks for a guess",
    async (route) => {
      const res = await request(app)
        .post("/api/" + route)
        .set("Authorization", "Bearer " + token);
      expect(res.status).toBe(400);
      expect(res.body).toEqual({
        status: "error",
        message: "Guess is required",
      });
    },
  );
});

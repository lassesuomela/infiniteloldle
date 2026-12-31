import request, { type Response } from "supertest";
import app from "../app";
import redisCache from "../cache/cache";
import { GuessCountKeys } from "../helpers/redisKeys";
import { endpoints, type Method } from "../openapi/endpoints";
import * as userV2 from "../models/v2/user";
import * as images from "../services/images";
import { defined } from "./helpers/defined";

// The documented schemas are strict, so a field the docs don't know about fails here.
function expectDocumented(res: Response, method: Method, path: string) {
  const endpoint = defined(
    endpoints.find((e) => e.method === method && e.path === path),
  );
  const documented = endpoint.responses[String(res.status)];
  const body: unknown = res.type === "application/json" ? res.body : res.text;

  expect({ path, status: res.status, documented: !!documented }).toEqual({
    path,
    status: res.status,
    documented: true,
  });
  expect({
    path,
    error: documented?.schema.safeParse(body).error?.message,
  }).toEqual({ path, error: undefined });
}

describe("OpenAPI response schemas match the real API", () => {
  let auth: string;
  let userId: number;

  const call = (method: Method, path: string, body?: object) => {
    const req = request(app)[method](`/api${path}`).set("Authorization", auth);
    return body ? req.send(body) : req;
  };

  beforeAll(async () => {
    const res = await request(app)
      .post("/api/user")
      .set("cf-ipcountry", "FI")
      .send({ nickname: "DocsTester" });
    expectDocumented(res, "post", "/user");
    auth = `Bearer ${res.body.token}`;
    userId = defined(await userV2.findByToken(res.body.token)).id;
  });

  afterAll(async () => {
    await request(app).delete("/api/user").set("Authorization", auth);
  });

  it.each([
    "/scoreboard",
    "/champions",
    "/items",
    "/oldItems",
    "/config",
    "/stats",
    "/stats/versus",
  ])("public GET %s", async (path) => {
    const res = await request(app).get(`/api${path}`);

    expect(res.body.status).toBe("success");
    expectDocumented(res, "get", path);
  });

  it.each(["/user", "/item", "/oldItem", "/splash", "/ability"])(
    "protected GET %s",
    async (path) => {
      // CI has no game images.
      const read = jest
        .spyOn(images, "readBase64")
        .mockResolvedValue("cGljdHVyZQ==");
      const res = await call("get", path);
      read.mockRestore();

      expect(res.body.status).toBe("success");
      expectDocumented(res, "get", path);
    },
  );

  it.each([
    ["/clue/champion/ability", GuessCountKeys.champion],
    ["/clue/champion/splash", GuessCountKeys.champion],
    ["/clue/splash/ability", GuessCountKeys.splash],
    ["/clue/ability/splash", GuessCountKeys.ability],
  ])("locked and unlocked clue %s", async (path, key) => {
    await redisCache.delete(key(userId));
    const locked = await call("get", path);
    expect(locked.body.clue).toBeNull();
    expectDocumented(locked, "get", path);

    await redisCache.set(key(userId), 50, 60);
    expectDocumented(await call("get", path), "get", path);
    await redisCache.delete(key(userId));
  });

  it.each([
    ["/guess", "Aatrox"],
    ["/splash", "Aatrox"],
    ["/ability", "Aatrox"],
    ["/item", "__item__"],
    ["/oldItem", "__oldItem__"],
  ])("POST %s", async (path, name) => {
    const list = name === "__item__" ? "/items" : "/oldItems";
    const guess = name.startsWith("__")
      ? (await request(app).get(`/api${list}`)).body.items[0].value
      : name;

    const res = await call("post", path, { guess });
    expect(res.body.status).toBe("success");
    expectDocumented(res, "post", path);

    expectDocumented(await call("post", path, { guess: "Nope" }), "post", path);
    expectDocumented(await call("post", path, {}), "post", path);
  });

  it("POST /guess with the correct champion", async () => {
    const user = defined(
      await userV2.findByToken(auth.slice("Bearer ".length)),
    );
    const champions = (await request(app).get("/api/champions")).body.champions;

    for (const { value } of champions) {
      const res = await call("post", "/guess", { guess: value });
      if (res.body.correctGuess) {
        expectDocumented(res, "post", "/guess");
        return;
      }
    }
    throw new Error(`Champion ${user.currentChampion} was never guessed`);
  }, 60000);

  it.each([
    "/user/champion",
    "/user/splash",
    "/user/item",
    "/user/oldItem",
    "/user/ability",
    "/user/country",
  ])("PUT %s", async (path) => {
    const res = await call("put", path);

    expect(res.body.status).toBe("success");
    expectDocumented(res, "put", path);
  });

  it("PUT /user/nickname, valid and invalid", async () => {
    const path = "/user/nickname";

    expectDocumented(
      await call("put", path, { nickname: "Renamed" }),
      "put",
      path,
    );
    expectDocumented(await call("put", path, {}), "put", path);
  });

  it("missing authorization header and unknown token", async () => {
    for (const endpoint of endpoints.filter((e) => e.auth)) {
      const { method, path } = endpoint;

      expectDocumented(await request(app)[method](`/api${path}`), method, path);
      const unknown = await request(app)
        [method](`/api${path}`)
        .set("Authorization", "Bearer unknown-token-value")
        .send({ guess: "Aatrox", nickname: "Nobody" });
      expectDocumented(unknown, method, path);
    }
  });

  it("DELETE /user", async () => {
    const res = await call("delete", "/user");

    expect(res.body.status).toBe("success");
    expectDocumented(res, "delete", "/user");
  });
});

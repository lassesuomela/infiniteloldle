import request from "supertest";
import app from "../app";

const UNKNOWN = "Bearer unknown-token-" + "0".repeat(50);

const TOKEN_INVALID = { status: "error", message: "Token is invalid" };
const NO_USER = {
  status: "error",
  message: "No user was found with that token",
};
const NO_ITEM = {
  status: "error",
  message: "Item was not found for that token",
};

type Method = "PUT" | "POST" | "GET";

interface AuthRoute {
  method: Method;
  path: string;
  body?: object;
}

const authRoutes: AuthRoute[] = [
  { method: "PUT", path: "/api/user/champion" },
  { method: "PUT", path: "/api/user/splash" },
  { method: "PUT", path: "/api/user/item" },
  { method: "PUT", path: "/api/user/oldItem" },
  { method: "PUT", path: "/api/user/ability" },
  { method: "POST", path: "/api/item", body: { guess: "Doran's Blade" } },
  { method: "POST", path: "/api/oldItem", body: { guess: "Doran's Blade" } },
  { method: "POST", path: "/api/guess", body: { guess: "Ahri" } },
  { method: "POST", path: "/api/splash", body: { guess: "Ahri" } },
  { method: "POST", path: "/api/ability", body: { guess: "Ahri" } },
  { method: "GET", path: "/api/splash" },
  { method: "GET", path: "/api/ability" },
  { method: "GET", path: "/api/clue/champion/splash" },
  { method: "GET", path: "/api/clue/champion/ability" },
  { method: "GET", path: "/api/clue/splash/ability" },
  { method: "GET", path: "/api/clue/ability/splash" },
];

const guessRoutes: string[] = [
  "/api/item",
  "/api/oldItem",
  "/api/guess",
  "/api/splash",
  "/api/ability",
];

const send = (route: AuthRoute): request.Test => {
  const agent = request(app);
  const req =
    route.method === "PUT"
      ? agent.put(route.path)
      : route.method === "POST"
        ? agent.post(route.path)
        : agent.get(route.path);
  const authed = req.set("Authorization", UNKNOWN);
  return route.body ? authed.send(route.body) : authed;
};

describe("authUser on authenticated routes", () => {
  it.each(
    authRoutes.map((route) => [route.method, route.path, route] as const),
  )(
    "%s %s answers 401 Token is invalid for an unknown token",
    async (_method, _path, route) => {
      const res = await send(route);

      expect(res.status).toBe(401);
      expect(res.body).toEqual(TOKEN_INVALID);
    },
  );

  it.each(guessRoutes)(
    "POST %s without a guess answers 401 for an unknown token",
    async (path) => {
      const res = await request(app).post(path).set("Authorization", UNKNOWN);

      expect(res.status).toBe(401);
      expect(res.body).toEqual(TOKEN_INVALID);
    },
  );
});

describe("routes that are not behind authUser", () => {
  it("PUT /api/user/nickname is not behind authUser and still answers No user was found with that token", async () => {
    const res = await request(app)
      .put("/api/user/nickname")
      .set("Authorization", UNKNOWN)
      .send({ nickname: "x" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual(NO_USER);
  });

  it("DELETE /api/user is not behind authUser and still answers No user was found with that token", async () => {
    const res = await request(app)
      .delete("/api/user")
      .set("Authorization", UNKNOWN);

    expect(res.status).toBe(200);
    expect(res.body).toEqual(NO_USER);
  });

  it("GET /api/user is not behind authUser", async () => {
    const res = await request(app)
      .get("/api/user")
      .set("Authorization", UNKNOWN);

    expect(res.status).not.toBe(401);
    expect(res.body.status).toBe("error");
  });

  it.each(["/api/item", "/api/oldItem"])(
    "GET %s is not behind authUser and still answers Item was not found for that token",
    async (path) => {
      const res = await request(app).get(path).set("Authorization", UNKNOWN);

      expect(res.status).toBe(200);
      expect(res.body).toEqual(NO_ITEM);
    },
  );
});

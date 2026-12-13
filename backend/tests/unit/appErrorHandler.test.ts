import request from "supertest";
import app from "../../app";

jest.mock("@sentry/node", () => ({
  init: jest.fn(),
  consoleLoggingIntegration: jest.fn(),
  pinoIntegration: jest.fn(),
  setupExpressErrorHandler: jest.fn(),
}));

jest.mock("../../controllers/statsController", () => ({
  GetAll: async (): Promise<void> => {
    throw new Error("boom");
  },
}));

describe("app error handler", () => {
  it("answers 500 Internal server error when a route handler rejects", async () => {
    const res = await request(app).get("/api/stats");

    expect(res.status).toBe(500);
    expect(res.headers["content-type"]).toMatch(/^application\/json/);
    expect(res.body).toEqual({
      status: "error",
      message: "Internal server error",
    });
  });
});

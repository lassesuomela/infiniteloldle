import request from "supertest";

jest.mock("dotenv/config", () => ({}));
// Prisma loads .env itself, which would fill in an unset NODE_ENV.
jest.mock("../../models/v2/prismaClient", () => ({}));
jest.mock("../../configs/logger", () => ({
  logger: {
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  },
}));
jest.mock("@sentry/node", () => ({
  init: jest.fn(),
  consoleLoggingIntegration: jest.fn(),
  pinoIntegration: jest.fn(),
  setupExpressErrorHandler: jest.fn(),
}));

const BROWSER = "Mozilla/5.0 (Windows NT 10.0) Chrome/120.0 Safari/537.36";
const originalEnv = process.env["NODE_ENV"];

async function loadApp(nodeEnv: string | undefined) {
  if (nodeEnv === undefined) {
    delete process.env["NODE_ENV"];
  } else {
    process.env["NODE_ENV"] = nodeEnv;
  }
  jest.resetModules();
  return (await import("../../app")).default;
}

const get = (app: Awaited<ReturnType<typeof loadApp>>, url: string) =>
  request(app).get(url).set("User-Agent", BROWSER);

describe("/api-docs", () => {
  afterAll(() => {
    process.env["NODE_ENV"] = originalEnv;
  });

  it.each(["dev", "development"])(
    "serves Swagger UI and the document without a token when NODE_ENV=%s",
    async (nodeEnv) => {
      const app = await loadApp(nodeEnv);

      const ui = await get(app, "/api-docs/");
      expect(ui.status).toBe(200);
      expect(ui.text).toContain('<div id="swagger-ui">');

      const init = await get(app, "/api-docs/swagger-ui-init.js");
      expect(init.status).toBe(200);

      const document = await get(app, "/api-docs/openapi.json");
      expect(document.status).toBe(200);
      expect(document.body.openapi).toMatch(/^3\.0\./);
    },
  );

  it.each(["production", "test", undefined])(
    "serves no docs when NODE_ENV=%s",
    async (nodeEnv) => {
      const app = await loadApp(nodeEnv);

      for (const url of ["/api-docs/", "/api-docs/openapi.json"]) {
        const anonymous = await get(app, url);
        expect(anonymous.body).toEqual({
          status: "error",
          message: "No authorization header found",
        });

        const withToken = await get(app, url).set(
          "Authorization",
          "Bearer 0123456789abcdef",
        );
        expect(withToken.status).toBe(404);
      }
    },
  );
});

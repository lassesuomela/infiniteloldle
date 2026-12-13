import { expect, test } from "./support/fixtures";
import { resolveE2EEnv } from "./support/env";
import { findUserByToken, querySql } from "./support/db";

test.describe("e2e harness", () => {
  test("resolveE2EEnv uses the local agent stack by default", () => {
    expect(resolveE2EEnv({})).toEqual({
      apiUrl: "http://127.0.0.1:8082/api",
      webPort: 5174,
      webUrl: "http://127.0.0.1:5174",
      mysqlContainer: "loldle-agent-mysql",
      mysqlPassword: "agent-throwaway",
    });
  });

  test("resolveE2EEnv honours overrides", () => {
    const env = resolveE2EEnv({
      E2E_API_URL: "http://localhost:9000/api",
      E2E_WEB_PORT: "6000",
    });
    expect(env.apiUrl).toBe("http://localhost:9000/api");
    expect(env.webPort).toBe(6000);
    expect(env.webUrl).toBe("http://127.0.0.1:6000");
  });

  test("resolveE2EEnv refuses a non-local API URL", () => {
    for (const apiUrl of [
      "https://www.infiniteloldle.com/api",
      "http://10.0.0.5:8081/api",
      "prod",
    ]) {
      expect(() => resolveE2EEnv({ E2E_API_URL: apiUrl })).toThrow(
        /127\.0\.0\.1|localhost/,
      );
    }
  });

  test("querySql refuses a container outside the agent stack", () => {
    expect(() => querySql("SELECT 1", { container: "loldle-mysql" })).toThrow(
      /loldle-agent-/,
    );
  });

  test("findUserByToken rejects a malformed token", () => {
    for (const token of ["x' OR '1'='1", "", "A".repeat(63)]) {
      expect(() => findUserByToken(token)).toThrow(/token/i);
    }
  });
});

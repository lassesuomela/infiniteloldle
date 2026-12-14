import { defineConfig, devices } from "@playwright/test";
import { resolveE2EEnv } from "./e2e/support/env";

const { apiUrl, webPort, webUrl } = resolveE2EEnv(process.env);

export default defineConfig({
  testDir: "e2e",
  testMatch: "**/*.e2e.ts",
  workers: 1,
  retries: 0,
  fullyParallel: false,
  reporter: "list",
  use: {
    baseURL: webUrl,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npm run dev -- --host 127.0.0.1 --port ${webPort} --strictPort`,
    url: webUrl,
    reuseExistingServer: false,
    env: { VITE_API_URL: apiUrl },
    timeout: 120_000,
  },
});

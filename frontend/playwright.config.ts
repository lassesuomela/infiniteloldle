import { defineConfig, devices } from "@playwright/test";

const apiUrl = process.env["E2E_API_URL"] ?? "http://127.0.0.1:8082/api";
const webPort = Number(process.env["E2E_WEB_PORT"] ?? "5174");

export default defineConfig({
  testDir: "e2e",
  testMatch: "**/*.e2e.ts",
  workers: 1,
  retries: 0,
  fullyParallel: false,
  reporter: "list",
  use: {
    baseURL: `http://127.0.0.1:${webPort}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npm run dev -- --host 127.0.0.1 --port ${webPort} --strictPort`,
    url: `http://127.0.0.1:${webPort}`,
    reuseExistingServer: false,
    env: { VITE_API_URL: apiUrl },
    timeout: 120_000,
  },
});

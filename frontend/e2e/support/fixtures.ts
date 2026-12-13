import { test as base, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { E2EEnv } from "./env";
import type { NetworkLog } from "./network";

type TestFixtures = {
  network: NetworkLog;
  player: { page: Page; token: string };
};

type WorkerFixtures = {
  e2eEnv: E2EEnv;
};

export const test = base.extend<TestFixtures, WorkerFixtures>({
  e2eEnv: [
    async ({}, use) => {
      await use(notImplemented());
    },
    { scope: "worker" },
  ],
  network: async ({}, use) => {
    await use(notImplemented());
  },
  player: async ({}, use) => {
    await use(notImplemented());
  },
});

function notImplemented(): never {
  throw new Error("not implemented");
}

export { expect };

import type { BrowserContext } from "@playwright/test";

export type NetworkLog = { blocked: string[]; productionHits: string[] };

export async function installNetworkGuard(
  context: BrowserContext,
): Promise<NetworkLog> {
  void context;
  throw new Error("not implemented");
}

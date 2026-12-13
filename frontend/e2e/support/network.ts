import type { BrowserContext, Route } from "@playwright/test";

export type NetworkLog = { blocked: string[]; productionHits: string[] };

// The CDN hosts serve the Bootstrap CSS/JS and fonts from index.html; nothing else may leave the machine.
const ALLOWED_HOSTS = new Set([
  "127.0.0.1",
  "localhost",
  "[::1]",
  "cdn.jsdelivr.net",
  "fonts.googleapis.com",
  "fonts.gstatic.com",
]);

const PRODUCTION_DOMAIN = "infiniteloldle.com";

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

function isProductionHost(host: string): boolean {
  return host === PRODUCTION_DOMAIN || host.endsWith(`.${PRODUCTION_DOMAIN}`);
}

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);
const API_RESOURCE_TYPES = new Set(["fetch", "xhr"]);

async function proxy(route: Route): Promise<void> {
  try {
    const response = await route.fetch();
    await route.fulfill({ response });
  } catch {
    await route.abort("failed");
  }
}

export async function installNetworkGuard(
  context: BrowserContext,
): Promise<NetworkLog> {
  const log: NetworkLog = { blocked: [], productionHits: [] };
  await context.route("**/*", async (route) => {
    const request = route.request();
    const url = request.url();
    const host = hostOf(url);
    // Answered through Playwright: Chromium's private network access check refuses a loopback fetch from an
    // opaque origin such as about:blank.
    if (host !== null && LOOPBACK_HOSTS.has(host) && API_RESOURCE_TYPES.has(request.resourceType())) {
      await proxy(route);
      return;
    }
    if (host !== null && ALLOWED_HOSTS.has(host)) {
      await route.fallback();
      return;
    }
    log.blocked.push(url);
    if (host !== null && isProductionHost(host)) {
      log.productionHits.push(url);
    }
    await route.abort("blockedbyclient");
  });
  return log;
}

export function assertNoProductionHits(log: NetworkLog): void {
  throw new Error("not implemented");
}

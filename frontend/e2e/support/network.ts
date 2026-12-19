import type {
  APIResponse,
  BrowserContext,
  Request,
  Route,
} from "@playwright/test";

export type NetworkLog = {
  // Aborted requests, plus redirect hops Chromium followed itself to a host off the allow-list. Those hops can only be
  // observed, not aborted, so they have already been sent when they appear here.
  blocked: string[];
  productionHits: string[];
};

const LOOPBACK_HOSTS = ["127.0.0.1", "localhost", "[::1]"];
// The CDN hosts serve the Bootstrap CSS/JS and fonts from index.html; nothing else may leave the machine.
const ALLOWED_HOSTS = new Set([
  ...LOOPBACK_HOSTS,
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

function isOpaqueOriginLoopbackFetch(request: Request, host: string): boolean {
  return (
    LOOPBACK_HOSTS.includes(host) && request.headers()["origin"] === "null"
  );
}

function record(log: NetworkLog, url: string, host: string | null): void {
  log.blocked.push(url);
  if (host !== null && isProductionHost(host)) {
    log.productionHits.push(url);
  }
}

function redirectTarget(response: APIResponse, url: string): string | null {
  const location = response.headers()["location"];
  if (
    response.status() < 300 ||
    response.status() >= 400 ||
    location === undefined
  ) {
    return null;
  }
  try {
    return new URL(location, url).href;
  } catch {
    return location;
  }
}

// Chromium's private network access check refuses a loopback fetch from an opaque origin such as about:blank, so
// only those requests are answered through Playwright. Everything the app sends from its own origin stays in
// Chromium, so cancellations and reloads behave as they do for a player.
// Opaque-origin redirects are unsupported: a 3xx to an allowed host is returned unchanged, and Chromium applies the
// same check if it tries to follow it, so the page sees an opaqueredirect or a failed fetch.
async function proxy(route: Route, log: NetworkLog): Promise<void> {
  const url = route.request().url();
  let response: APIResponse;
  try {
    response = await route.fetch({ maxRedirects: 0 });
  } catch {
    await route.abort("failed");
    return;
  }
  const target = redirectTarget(response, url);
  if (target !== null) {
    const targetHost = hostOf(target);
    if (targetHost === null || !ALLOWED_HOSTS.has(targetHost)) {
      record(log, target, targetHost);
      await route.abort("blockedbyclient");
      return;
    }
  }
  await route.fulfill({ response });
}

export async function installNetworkGuard(
  context: BrowserContext,
): Promise<NetworkLog> {
  const log: NetworkLog = { blocked: [], productionHits: [] };
  // Playwright does not route redirect hops of requests Chromium sends itself.
  context.on("request", (request) => {
    if (request.redirectedFrom() === null) {
      return;
    }
    const host = hostOf(request.url());
    if (host !== null && ALLOWED_HOSTS.has(host)) {
      return;
    }
    record(log, request.url(), host);
  });
  await context.route("**/*", async (route) => {
    const request = route.request();
    const url = request.url();
    const host = hostOf(url);
    if (host !== null && isOpaqueOriginLoopbackFetch(request, host)) {
      await proxy(route, log);
      return;
    }
    if (host !== null && ALLOWED_HOSTS.has(host)) {
      await route.fallback();
      return;
    }
    record(log, url, host);
    await route.abort("blockedbyclient");
  });
  return log;
}

export function assertNoProductionHits(log: NetworkLog): void {
  if (log.productionHits.length > 0) {
    throw new Error(
      `Requests reached ${PRODUCTION_DOMAIN}; the e2e suite must stay on the local agent stack:\n${log.productionHits.join("\n")}`,
    );
  }
}

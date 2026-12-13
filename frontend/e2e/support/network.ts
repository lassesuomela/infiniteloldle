import type { APIResponse, BrowserContext, Request, Route } from "@playwright/test";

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
  return LOOPBACK_HOSTS.includes(host) && request.headers()["origin"] === "null";
}

function record(log: NetworkLog, url: string, host: string | null): void {
  log.blocked.push(url);
  if (host !== null && isProductionHost(host)) {
    log.productionHits.push(url);
  }
}

function redirectTarget(response: APIResponse, url: string): string | null {
  const location = response.headers()["location"];
  if (response.status() < 300 || response.status() >= 400 || location === undefined) {
    return null;
  }
  try {
    return new URL(location, url).href;
  } catch {
    return location;
  }
}

const MAX_PROXY_REDIRECTS = 5;
const BODY_HEADERS = new Set([
  "content-type",
  "content-length",
  "content-encoding",
  "content-language",
  "content-location",
]);

type ProxiedRequest = { url: string; method: string; headers: Record<string, string>; postData?: Buffer };

// Matches the fetch spec: a 303, or a 301/302 after a POST, is re-sent as a GET without a body.
function nextHop(current: ProxiedRequest, status: number, target: string): ProxiedRequest {
  const becomesGet =
    (status === 303 && current.method !== "HEAD") ||
    ((status === 301 || status === 302) && current.method === "POST");
  if (!becomesGet) {
    return { ...current, url: target };
  }
  const headers = Object.fromEntries(
    Object.entries(current.headers).filter(([name]) => !BODY_HEADERS.has(name)),
  );
  return { url: target, method: "GET", headers, postData: Buffer.alloc(0) };
}

// Chromium's private network access check refuses a loopback fetch from an opaque origin such as about:blank, so
// only those requests are answered through Playwright. Everything the app sends from its own origin stays in
// Chromium, so cancellations and reloads behave as they do for a player.
// Redirects are followed here, hop by hop, because Chromium would apply the same check to a 3xx it follows itself.
async function proxy(route: Route, log: NetworkLog): Promise<void> {
  const request = route.request();
  let current: ProxiedRequest = { url: request.url(), method: request.method(), headers: request.headers() };
  for (let hop = 0; hop <= MAX_PROXY_REDIRECTS; hop += 1) {
    let response: APIResponse;
    try {
      response = await route.fetch({ ...current, maxRedirects: 0 });
    } catch {
      await route.abort("failed");
      return;
    }
    const target = redirectTarget(response, current.url);
    if (target === null) {
      await route.fulfill({ response });
      return;
    }
    const targetHost = hostOf(target);
    if (targetHost === null || !ALLOWED_HOSTS.has(targetHost)) {
      record(log, target, targetHost);
      await route.abort("blockedbyclient");
      return;
    }
    current = nextHop(current, response.status(), target);
  }
  await route.abort("failed");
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

export type E2EEnv = {
  apiUrl: string;
  webPort: number;
  webUrl: string;
  mysqlContainer: string;
  mysqlPassword: string;
};

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost"]);

const DEFAULTS = {
  apiUrl: "http://127.0.0.1:8082/api",
  webPort: "5174",
  mysqlContainer: "loldle-agent-mysql",
  mysqlPassword: "agent-throwaway",
} as const;

function valueOrDefault(value: string | undefined, fallback: string): string {
  return value === undefined || value === "" ? fallback : value;
}

function assertLocalUrl(name: string, value: string): void {
  let host: string;
  try {
    host = new URL(value).hostname;
  } catch {
    throw new Error(
      `${name} must be a URL on 127.0.0.1 or localhost, got "${value}"`,
    );
  }
  if (!LOCAL_HOSTS.has(host)) {
    throw new Error(
      `${name} must point at 127.0.0.1 or localhost (the e2e suite never runs against a remote API), got "${value}"`,
    );
  }
}

function parsePort(name: string, value: string): number {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`${name} must be a port number, got "${value}"`);
  }
  return port;
}

export function resolveE2EEnv(env: Record<string, string | undefined>): E2EEnv {
  const apiUrl = valueOrDefault(env["E2E_API_URL"], DEFAULTS.apiUrl);
  assertLocalUrl("E2E_API_URL", apiUrl);
  const webPort = parsePort(
    "E2E_WEB_PORT",
    valueOrDefault(env["E2E_WEB_PORT"], DEFAULTS.webPort),
  );
  return {
    apiUrl,
    webPort,
    webUrl: `http://127.0.0.1:${webPort}`,
    mysqlContainer: valueOrDefault(
      env["E2E_MYSQL_CONTAINER"],
      DEFAULTS.mysqlContainer,
    ),
    mysqlPassword: valueOrDefault(
      env["E2E_MYSQL_PASSWORD"],
      DEFAULTS.mysqlPassword,
    ),
  };
}

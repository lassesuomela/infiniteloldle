import { z } from "zod";

export const SOCKET_LIMITS = {
  maxConnections: 2000,
  maxConnectionsPerAddress: 32,
};

const env = z.object({
  // The frontend is same-origin in production; only local development needs this.
  SOCKET_CORS_ORIGIN: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.url().optional(),
  ),
  // Where rendered versus pictures are kept. Unset, they stay in memory only and
  // none are made ahead.
  PICTURE_CACHE_DIR: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().optional(),
  ),
  // In the server's time zone, which is UTC in Docker.
  PICTURE_REFRESH_HOUR: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.coerce.number().int().min(0).max(23).default(3),
  ),
});

export function readVersusConfig(values: NodeJS.ProcessEnv) {
  const parsed = env.parse(values);
  return {
    corsOrigin: parsed.SOCKET_CORS_ORIGIN,
    pictureDir: parsed.PICTURE_CACHE_DIR,
    pictureRefreshHour: parsed.PICTURE_REFRESH_HOUR,
  };
}

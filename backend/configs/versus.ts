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
});

export const readVersusConfig = (values: NodeJS.ProcessEnv) => ({
  corsOrigin: env.parse(values).SOCKET_CORS_ORIGIN,
});

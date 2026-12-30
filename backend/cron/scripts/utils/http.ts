import { setTimeout as sleep } from "node:timers/promises";
import axios from "axios";
import type { z } from "zod";

const TIMEOUT_MS = 30_000;
const ATTEMPTS = 3;

/** DDragon answers 403 for a file it doesn't have, so other 4xx are final. */
const isTemporary = (err: unknown): boolean => {
  if (!axios.isAxiosError(err)) return false;
  const status = err.response?.status;
  return (
    status === undefined || status === 408 || status === 429 || status >= 500
  );
};

async function withRetry<T>(request: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await request();
    } catch (err) {
      if (attempt === ATTEMPTS || !isTemporary(err)) throw err;
      await sleep(1000 * attempt);
    }
  }
}

export async function getJson<T>(
  url: string,
  schema: z.ZodType<T>,
): Promise<T> {
  const { data } = await withRetry(() =>
    axios.get<unknown>(url, { timeout: TIMEOUT_MS }),
  );
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    throw new Error(`Unexpected response from ${url}: ${parsed.error.message}`);
  }
  return parsed.data;
}

export async function getBuffer(url: string): Promise<Buffer> {
  const { data } = await withRetry(() =>
    axios.get<ArrayBuffer>(url, {
      responseType: "arraybuffer",
      timeout: TIMEOUT_MS,
    }),
  );
  return Buffer.from(data);
}

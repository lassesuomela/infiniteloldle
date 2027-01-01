import { z } from "zod";
import cache from "../../cache/cache";
import { VersusKeys } from "../../helpers/redisKeys";
import type { Room } from "./room";
import { logger } from "../../configs/logger";

// Bump when `Room` changes shape, so a deploy drops rooms it can't read.
const FORMAT = 3;
const TTL_SECONDS = 1800;

const stored = z.looseObject({
  format: z.literal(FORMAT),
  savedAt: z.number(),
  room: z.looseObject({
    code: z.string(),
    players: z.array(z.looseObject({ id: z.number() })),
  }),
});

/** Writes the room to Redis and adds it to the stored set. The entry expires after 30 minutes unless touched. */
export async function saveRoom(room: Room, savedAt: number): Promise<void> {
  logger.debug({ code: room.code }, "Saving room to Redis");
  const value = { format: FORMAT, savedAt, room };
  await Promise.all([
    cache.set(VersusKeys.room(room.code), value, TTL_SECONDS),
    cache.sadd(VersusKeys.rooms, room.code),
  ]);
}

/** Extends a stored room's expiry without rewriting it, for saves where nothing changed. */
export async function touchRoom(code: string): Promise<void> {
  await cache.updateTTL(VersusKeys.room(code), TTL_SECONDS);
}

export async function deleteRoom(code: string): Promise<void> {
  await Promise.all([
    cache.delete(VersusKeys.room(code)),
    cache.srem(VersusKeys.rooms, code),
  ]);
}

/**
 * Loads every stored room. An entry in another format (for example, written before
 * a `Room` shape change) is deleted rather than read.
 */
export async function loadRooms(): Promise<{ room: Room; savedAt: number }[]> {
  logger.debug("Loading all rooms from Redis");
  const codes = await cache.smembers(VersusKeys.rooms);
  const loaded = await Promise.all(
    codes.map(async (code) => {
      const value = await cache.get(VersusKeys.room(code));
      const parsed = stored.safeParse(value);
      if (!parsed.success) {
        await deleteRoom(code);
        return null;
      }
      // Only this module writes these keys, and `format` guards the shape.
      return value as { room: Room; savedAt: number };
    }),
  );
  return loaded.filter((entry) => entry !== null);
}

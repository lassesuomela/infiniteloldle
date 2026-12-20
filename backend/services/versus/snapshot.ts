import { z } from "zod";
import cache from "../../cache/cache";
import { VersusKeys } from "../../helpers/redisKeys";
import type { Room } from "./room";

// Bump when `Room` changes shape, so a deploy drops rooms it can't read.
const FORMAT = 2;
const TTL_SECONDS = 1800;

const stored = z.looseObject({
  format: z.literal(FORMAT),
  savedAt: z.number(),
  room: z.looseObject({
    code: z.string(),
    players: z.array(z.looseObject({ id: z.number() })),
  }),
});

export async function saveRoom(room: Room, savedAt: number): Promise<void> {
  const value = { format: FORMAT, savedAt, room };
  await Promise.all([
    cache.set(VersusKeys.room(room.code), value, TTL_SECONDS),
    cache.sadd(VersusKeys.rooms, room.code),
  ]);
}

export async function touchRoom(code: string): Promise<void> {
  await cache.updateTTL(VersusKeys.room(code), TTL_SECONDS);
}

export async function deleteRoom(code: string): Promise<void> {
  await Promise.all([
    cache.delete(VersusKeys.room(code)),
    cache.srem(VersusKeys.rooms, code),
  ]);
}

export async function loadRooms(): Promise<{ room: Room; savedAt: number }[]> {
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

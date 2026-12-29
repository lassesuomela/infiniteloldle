import { z } from "zod";
import { MAX_PLAYERS, VERSUS_MODES } from "../types/versus";

export const noBody = z.object({});

export const roomCodeBody = z.object({
  code: z
    .string()
    .max(20)
    .transform((value) => value.replace(/\s/g, "").toUpperCase())
    .pipe(z.string().regex(/^[A-Z0-9]{8}$/, "Invalid room code")),
});

export const kickBody = z.object({ playerId: z.number().int().positive() });

export const settingsBody = z.object({
  settings: z
    .object({
      maxPlayers: z.number().int().min(2).max(MAX_PLAYERS),
      rounds: z.number().int().min(1).max(10),
      modes: z
        .array(z.enum(VERSUS_MODES))
        .min(1)
        .max(VERSUS_MODES.length)
        .refine((modes) => new Set(modes).size === modes.length, "Duplicate"),
      timeLimitSec: z.union([
        z.literal(30),
        z.literal(60),
        z.literal(90),
        z.literal(120),
        z.literal(180),
        z.null(),
      ]),
      scoring: z.enum(["first", "speed"]),
      monochrome: z.boolean(),
      flipped: z.boolean(),
      simpleResource: z.boolean(),
      blur: z.enum(["smooth", "blocky"]),
    })
    .partial(),
});

export const readyBody = z.object({ ready: z.boolean() });

export const startBody = z.object({ force: z.boolean().optional() });

export const roundReadyBody = z.object({ roundId: z.string().max(40) });

export const versusGuessBody = z.object({
  guess: z.string().trim().min(1).max(60),
});

export const chatBody = z.object({
  text: z.string().trim().min(1).max(200),
});

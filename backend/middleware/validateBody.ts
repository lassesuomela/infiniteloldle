import type { RequestHandler } from "express";
import type { z } from "zod";
import type { ApiErrorBody } from "../types/api";

export const validateBody =
  (schema: z.ZodType): RequestHandler =>
  (req, res, next) => {
    // Express leaves req.body undefined when the request has no JSON body.
    const result = schema.safeParse(req.body ?? {});
    if (!result.success) {
      res.status(400).json({
        status: "error",
        message: result.error.issues[0]?.message ?? "Invalid request body",
      } satisfies ApiErrorBody);
      return;
    }
    req.body = result.data;
    next();
  };

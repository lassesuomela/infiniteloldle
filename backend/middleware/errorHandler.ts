import type { ErrorRequestHandler } from "express";
import { logger } from "../configs/logger";
import { AppError } from "../services/errors";
import type { ApiErrorBody } from "../types/api";

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof AppError) {
    res.status(err.status).json({
      status: "error",
      message: err.message,
    } satisfies ApiErrorBody);
    return;
  }
  logger.error(
    { err, method: req.method, path: req.path },
    "Unhandled request error",
  );
  res.status(500).json({
    status: "error",
    message: "Internal server error",
  } satisfies ApiErrorBody);
};

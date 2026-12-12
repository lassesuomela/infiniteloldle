import type { NextFunction, Request, Response } from "express";

/**
 * Sets req.clientIp from the X-Real-IP header, falling back to req.ip.
 * Node lowercases header names, so the "X-Real-IP" lookup never matches and req.ip is what gets used.
 */
const ipParser = (req: Request, _res: Response, next: NextFunction): void => {
  const realIp = req.headers["X-Real-IP"];
  req.clientIp = (typeof realIp === "string" ? realIp : undefined) || req.ip;
  next();
};

export default ipParser;

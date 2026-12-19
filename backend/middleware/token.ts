import type { NextFunction, Request, Response } from "express";

const token = (req: Request, res: Response, next: NextFunction): void => {
  const header = req.headers.authorization;

  if (!header) {
    res.json({
      status: "error",
      message: "No authorization header found",
    });
    return;
  }

  if (header.split(" ").length !== 2) {
    res.json({
      status: "error",
      message: "Malformed authorization header",
    });
    return;
  }
  const authorization = header.split(" ")[1];
  if (!authorization || authorization.length < 10) {
    res.json({ status: "error", message: "Token is required" });
    return;
  }

  req.token = authorization;
  next();
};

// For handlers behind this middleware, which looks up nothing by itself.
export function getToken(req: Pick<Request, "token">): string {
  if (!req.token) {
    throw new Error("token middleware did not run for this route");
  }
  return req.token;
}

export default token;

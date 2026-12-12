import "dotenv/config";
import type { NextFunction, Request, Response } from "express";
import { UAParser } from "ua-parser-js";

const checkRequest = (req: Request, res: Response, next: NextFunction) => {
  if (process.env["NODE_ENV"] === "dev" || process.env["NODE_ENV"] === "test") {
    next();
    return;
  }
  const ua = req.get("User-Agent");
  if (ua === undefined || ua === "-" || ua === "") {
    return res.status(444);
  }

  if (ua.includes("wget") || ua.includes("curl") || ua.includes("python")) {
    return res.status(444);
  }

  if (ua.includes("Googlebot") || ua.includes("Mediapartners-Google")) {
    return next();
  }

  const parsedUA = new UAParser(ua).getResult();
  if (parsedUA.browser.name === undefined) {
    return res.status(444);
  }
  next();
};

export { checkRequest };

import type { NextFunction, Request, Response } from "express";
import token from "../../middleware/token";

interface FakeRequest {
  headers: { authorization?: string };
  token?: string;
}

interface FakeResponse {
  json: jest.Mock;
}

const run = (
  authorization?: string,
): { req: FakeRequest; res: FakeResponse; next: jest.Mock } => {
  const req: FakeRequest = {
    headers: authorization === undefined ? {} : { authorization },
  };
  const res: FakeResponse = { json: jest.fn() };
  const next = jest.fn();
  token(
    req as unknown as Request,
    res as unknown as Response,
    next as unknown as NextFunction,
  );
  return { req, res, next };
};

describe("token middleware", () => {
  it("rejects a request without an Authorization header", () => {
    const { req, res, next } = run();

    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "error",
      message: "No authorization header found",
    });
    expect(next).not.toHaveBeenCalled();
    expect(req.token).toBeUndefined();
  });

  it("rejects a malformed Authorization header", () => {
    for (const header of ["Bearer", "Bearer a b"]) {
      const { req, res, next } = run(header);

      expect(res.json).toHaveBeenCalledTimes(1);
      expect(res.json).toHaveBeenCalledWith({
        status: "error",
        message: "Malformed authorization header",
      });
      expect(next).not.toHaveBeenCalled();
      expect(req.token).toBeUndefined();
    }
  });

  it("rejects a token shorter than 10 characters", () => {
    const { req, res, next } = run("Bearer abc");

    expect(res.json).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      status: "error",
      message: "Token is required",
    });
    expect(next).not.toHaveBeenCalled();
    expect(req.token).toBeUndefined();
  });

  it("stores the bearer token and calls next", () => {
    const { req, res, next } = run("Bearer abcdefghijk");

    expect(req.token).toBe("abcdefghijk");
    expect(next).toHaveBeenCalledTimes(1);
    expect(res.json).not.toHaveBeenCalled();
  });
});

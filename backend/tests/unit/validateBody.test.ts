import express from "express";
import request from "supertest";
import { z } from "zod";
import { validateBody } from "../../middleware/validateBody";

const schema = z.object(
  { name: z.string("Name must be a string").default("anonymous") },
  "Request body must be a JSON object",
);

const app = express();
app.use(express.json());
app.post("/echo", validateBody(schema), (req, res) => {
  res.json({ body: req.body as unknown });
});

describe("validateBody", () => {
  it("answers 400 with the first issue and skips the handler", async () => {
    const res = await request(app).post("/echo").send({ name: 1 });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      status: "error",
      message: "Name must be a string",
    });
  });

  it("parses a request without a body as an empty object", async () => {
    const res = await request(app).post("/echo");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ body: { name: "anonymous" } });
  });

  it("hands the handler the parsed body", async () => {
    const res = await request(app)
      .post("/echo")
      .send({ name: "Teemo", score: 999 });

    expect(res.body).toEqual({ body: { name: "Teemo" } });
  });
});

import request from "supertest";
import app from "../../app";
import { logger } from "../../configs/logger";
import * as userV2 from "../../models/v2/user";
import * as championV2 from "../../models/v2/champion";
import * as itemV2 from "../../models/v2/item";
import * as oldItemV2 from "../../models/v2/oldItem";
import * as statsRepo from "../../models/v2/stats";

jest.mock("../../models/v2/user");
jest.mock("../../models/v2/champion");
jest.mock("../../models/v2/item");
jest.mock("../../models/v2/oldItem");
jest.mock("../../models/v2/stats");

const AUTH = "Bearer failing-token-value";
const down = new Error("database is down");
const generic = { status: "error", message: "Internal server error" };

beforeEach(() => {
  jest.spyOn(logger, "error").mockImplementation(() => undefined);
  jest.mocked(userV2.findByToken).mockRejectedValue(down);
  jest.mocked(championV2.findAllNamesAndKeys).mockRejectedValue(down);
  jest.mocked(championV2.findAllIds).mockRejectedValue(down);
  jest.mocked(itemV2.findAllNames).mockRejectedValue(down);
  jest.mocked(itemV2.findAllItemIds).mockRejectedValue(down);
  jest.mocked(oldItemV2.findAllNames).mockRejectedValue(down);
  jest.mocked(oldItemV2.findAllIds).mockRejectedValue(down);
});

describe("unexpected failures answer a plain 500", () => {
  it.each(["/champions", "/items", "/oldItems"])(
    "GET %s does not send the database error",
    async (route) => {
      const res = await request(app).get(`/api${route}`);

      expect(res.status).toBe(500);
      expect(res.body).toEqual(generic);
    },
  );

  it("POST /user", async () => {
    const res = await request(app).post("/api/user").send({});

    expect(res.status).toBe(500);
    expect(res.body).toEqual(generic);
  });

  it("PUT /user/champion", async () => {
    jest.mocked(userV2.findByToken).mockResolvedValue({ id: 1 } as never);

    const res = await request(app)
      .put("/api/user/champion")
      .set("Authorization", AUTH);

    expect(res.status).toBe(500);
    expect(res.body).toEqual(generic);
  });

  it.each(["/item", "/oldItem"])("GET %s", async (route) => {
    const res = await request(app)
      .get(`/api${route}`)
      .set("Authorization", AUTH);

    expect(res.status).toBe(500);
    expect(res.body).toEqual(generic);
  });

  it.each(["/stats", "/scoreboard"])("GET %s logs the cause", async (route) => {
    jest.mocked(statsRepo.findLatestActivity).mockRejectedValue(down);
    jest.mocked(userV2.count).mockRejectedValue(down);

    const res = await request(app).get(`/api${route}`);

    expect(res.status).toBe(500);
    expect(res.body).toEqual(generic);
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ err: down }),
      "Unhandled request error",
    );
  });
});

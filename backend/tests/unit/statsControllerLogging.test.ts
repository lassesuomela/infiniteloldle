import type { RowDataPacket } from "mysql2";
import * as statsController from "../../controllers/statsController";
import * as statsModel from "../../models/statsModel";
import * as cache from "../../middleware/cache";
import * as skin from "../../models/v2/skin";
import { logger } from "../../configs/logger";

jest.mock("../../models/statsModel");
jest.mock("../../middleware/cache");
jest.mock("../../models/v2/skin");

const mockedStats = jest.mocked(statsModel);
const mockedCache = jest.mocked(cache);
const mockedSkin = jest.mocked(skin);

interface FakeResponse {
  status: jest.Mock;
  json: jest.Mock;
  set: jest.Mock;
}

const fakeResponse = (): FakeResponse => {
  const res: FakeResponse = {
    status: jest.fn(),
    json: jest.fn(),
    set: jest.fn(),
  };
  res.status.mockReturnValue(res);
  res.json.mockReturnValue(res);
  return res;
};

const callGetAll = async (): Promise<FakeResponse> => {
  const res = fakeResponse();
  const answered = new Promise<void>((resolve) => {
    res.json.mockImplementation(() => {
      resolve();
      return res;
    });
  });
  statsController.GetAll({ path: "/api/stats" } as never, res as never);
  await answered;
  return res;
};

let loggerErrorSpy: jest.SpyInstance;
let consoleLogSpy: jest.SpyInstance;
let consoleErrorSpy: jest.SpyInstance;

beforeEach(() => {
  loggerErrorSpy = jest
    .spyOn(logger, "error")
    .mockImplementation(() => undefined);
  consoleLogSpy = jest
    .spyOn(console, "log")
    .mockImplementation(() => undefined);
  consoleErrorSpy = jest
    .spyOn(console, "error")
    .mockImplementation(() => undefined);
  mockedCache.checkCache.mockReturnValue(false);
});

afterEach(() => {
  loggerErrorSpy.mockRestore();
  consoleLogSpy.mockRestore();
  consoleErrorSpy.mockRestore();
  jest.resetAllMocks();
});

describe("statsController GetAll logging", () => {
  it("GetAll logs a stats query failure at error and answers 500", async () => {
    const err = new Error("query failed");
    mockedStats.getAll.mockImplementation(((
      cb: (e: Error | null, r: undefined) => void,
    ) => cb(err, undefined)) as never);

    const res = await callGetAll();

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      status: "error",
      error: "No statistics data found",
    });
    expect(loggerErrorSpy).toHaveBeenCalledWith(
      expect.objectContaining({ err }),
      expect.any(String),
    );
    expect(consoleLogSpy).not.toHaveBeenCalled();
  });

  it("GetAll logs a statistics processing failure at error", async () => {
    const err = new Error("skins failed");
    const rows: RowDataPacket[][] = [];
    mockedStats.getAll.mockImplementation(((
      cb: (e: Error | null, r: RowDataPacket[][]) => void,
    ) => cb(null, rows)) as never);
    mockedSkin.findAll.mockRejectedValue(err);

    const res = await callGetAll();

    expect(loggerErrorSpy).toHaveBeenCalledWith(
      expect.objectContaining({ err }),
      expect.any(String),
    );
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      status: "error",
      error: "Error processing statistics data",
    });
    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });
});
